import Foundation
import Observation

/// Cards you want, with an optional target price (docs/design/wishlist.md). The same list as the
/// website's Watchlist: it syncs with the account's `user_data` row the way the website does
/// (web/src/lib/sync.ts): the newest copy wins as a whole, and the first sync on a phone keeps
/// both lists. Items and settings are kept as raw JSON, so fields this app doesn't know about
/// (from a newer website) are never dropped.
@MainActor
@Observable
final class Watchlist {
    static let shared = Watchlist()

    /// One watched card, as stored: `cardId`, `variant`, `target`, `createdAt`, `alert`, plus anything else.
    struct Item: Identifiable, Equatable {
        var raw: [String: Any]
        var cardId: String { raw["cardId"] as? String ?? "" }
        var variant: String? { raw["variant"] as? String }
        var target: Double? { (raw["target"] as? NSNumber)?.doubleValue }
        var alert: Bool { raw["alert"] as? Bool ?? false }
        var id: String { "\(cardId)|\(variant ?? "")" }
        static func == (a: Item, b: Item) -> Bool { NSDictionary(dictionary: a.raw).isEqual(to: b.raw) }
    }

    private(set) var items: [Item] = []
    /// Synced settings (the website's too). Only `alertTopic` and `alerts` are used here.
    private(set) var settings: [String: Any] = [:]
    private(set) var lastError: String?

    private var changedAt: Double = 0
    /// The account this phone's copy last synced with. nil: never synced (made while signed out).
    private var owner: String?
    @ObservationIgnored private var pending: Task<Void, Never>?
    @ObservationIgnored private var syncing = false

    private var file: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("watchlist.json")
    }

    private init() { load() }

    // MARK: Reading

    func item(_ cardId: String) -> Item? { items.first { $0.cardId == cardId } }
    func isWatched(_ cardId: String) -> Bool { item(cardId) != nil }
    var alertTopic: String? { settings["alertTopic"] as? String }
    var alertsOn: Bool { settings["alerts"] as? Bool ?? false }

    // MARK: Changing

    /// Adds or updates a card. `target` nil means no target; `alert` only counts with a target.
    func watch(_ cardId: String, variant: String?, target: Double?, alert: Bool) {
        var raw = item(cardId)?.raw ?? ["cardId": cardId, "createdAt": Int64(Date().timeIntervalSince1970 * 1000)]
        raw["variant"] = variant.map { $0 as Any } ?? NSNull()
        raw["target"] = target.map { NSNumber(value: $0) as Any } ?? NSNull()
        raw["alert"] = target != nil && alert
        if let i = items.firstIndex(where: { $0.cardId == cardId }) { items[i].raw = raw } else { items.insert(Item(raw: raw), at: 0) }
        changed()
    }

    func stopWatching(_ cardId: String) {
        items.removeAll { $0.cardId == cardId }
        changed()
    }

    func setAlerts(topic: String?, on: Bool) {
        settings["alertTopic"] = topic.map { $0 as Any } ?? NSNull()
        settings["alerts"] = on
        changed()
    }

    /// Sets one synced setting and syncs it (used by binders).
    func setSetting(_ key: String, _ value: Any) {
        settings[key] = value
        changed()
    }

    private func changed() {
        changedAt = Date().timeIntervalSince1970 * 1000
        save()
        syncSoon()
    }

    // MARK: Storage on the phone

    private func load() {
        guard let data = try? Data(contentsOf: file),
              let doc = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        items = (doc["watchlist"] as? [[String: Any]] ?? []).map(Item.init)
        settings = doc["settings"] as? [String: Any] ?? [:]
        changedAt = (doc["changedAt"] as? NSNumber)?.doubleValue ?? 0
        owner = doc["owner"] as? String
    }

    private func save() {
        var doc: [String: Any] = ["watchlist": items.map(\.raw), "settings": settings, "changedAt": changedAt]
        if let owner { doc["owner"] = owner }
        if let data = try? JSONSerialization.data(withJSONObject: doc) { try? data.write(to: file, options: .atomic) }
    }

    // MARK: Sync (the website's rules)

    private struct State: Codable { var synced = false; var syncedAt: Double = 0 }
    private func stateKey(_ user: String) -> String { "account.watchlist.\(user)" }
    private func loadState(_ user: String) -> State {
        UserDefaults.standard.data(forKey: stateKey(user)).flatMap { try? JSONDecoder().decode(State.self, from: $0) } ?? State()
    }
    private func saveState(_ s: State, _ user: String) { UserDefaults.standard.set(try? JSONEncoder().encode(s), forKey: stateKey(user)) }

    func syncSoon() {
        guard Account.shared.isSignedIn else { return }
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(for: .seconds(1.5))
            guard !Task.isCancelled else { return }
            await sync()
        }
    }

    func sync() async {
        guard Account.shared.isSignedIn, !syncing, let user = Account.shared.userID else { return }
        syncing = true
        defer { syncing = false }
        var state = loadState(user)
        let now = Date().timeIntervalSince1970 * 1000
        // This phone's copy belongs to someone else (they signed out, this person signed in):
        // never mix it into this account, and never send its alert topic here.
        if let owner, owner != user {
            items = []; settings = [:]; changedAt = 0
            state = State()
        }
        func push(_ list: [[String: Any]], _ s: [String: Any]) async throws {
            _ = try await Account.shared.rest("user_data", method: "POST", json: ["watchlist": list, "settings": s, "updated_at": Int64(now)],
                                              prefer: "resolution=merge-duplicates,return=minimal")
        }
        do {
            let data = try await Account.shared.rest("user_data?select=watchlist,settings,updated_at")
            let row = (try JSONSerialization.jsonObject(with: data) as? [[String: Any]])?.first
            guard let row else {
                // Nothing in the account yet: this phone's list becomes the account's.
                if !items.isEmpty || !settings.isEmpty { try await push(items.map(\.raw), settings) }
                state.synced = true; state.syncedAt = now; saveState(state, user)
                owner = user; save()
                lastError = nil
                return
            }
            let remote = (row["watchlist"] as? [[String: Any]] ?? []).map(Item.init)
            let remoteSettings = row["settings"] as? [String: Any] ?? [:]
            let remoteAt = (row["updated_at"] as? NSNumber)?.doubleValue ?? 0
            if !state.synced {
                // First sync on this phone: keep both lists; the account's settings win unless it has none.
                var union = remote
                for i in items where !union.contains(where: { $0.id == i.id }) { union.append(i) }
                let s = remoteSettings.isEmpty ? settings : remoteSettings
                if union.count != remote.count || remoteSettings.isEmpty && !settings.isEmpty { try await push(union.map(\.raw), s) }
                items = union; settings = s
                state.synced = true; state.syncedAt = now
            } else if changedAt > state.syncedAt {
                // Changed here since the last sync: this phone's copy wins.
                try await push(items.map(\.raw), settings)
                state.syncedAt = now
            } else if remoteAt > state.syncedAt {
                items = remote; settings = remoteSettings
                state.syncedAt = remoteAt
            }
            owner = user
            save()
            saveState(state, user)
            lastError = nil
        } catch {
            lastError = error.localizedDescription
        }
    }
}

// MARK: Binders (docs/design/binders.md)
// The binder list lives in the same synced settings as the website's (`settings.binders`, `settings.mainBinderName`),
// kept as raw JSON so fields from a newer website are never dropped.

struct Binder: Identifiable, Equatable {
    static let main = UUID(uuidString: "00000000-0000-0000-0000-000000000001")!
    static let maxCount = 50
    var id: UUID
    var name: String
    var createdAt: Double
    var order: Int
    var isMain: Bool { id == Binder.main }

    /// "Give it a name." / "You already have a binder with that name." / nil when fine.
    static func nameError(_ name: String, in all: [Binder], except: UUID? = nil) -> String? {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if n.isEmpty { return "Give it a name." }
        if all.contains(where: { $0.id != except && $0.name.trimmingCharacters(in: .whitespaces).lowercased() == n.lowercased() }) {
            return "You already have a binder with that name."
        }
        return nil
    }
}

extension Watchlist {
    /// Your own binders, in order (not Main).
    var ownBinders: [Binder] {
        let raw = settings["binders"] as? [[String: Any]] ?? []
        return raw.compactMap { d -> Binder? in
            guard let id = (d["id"] as? String).flatMap(UUID.init(uuidString:)), let name = d["name"] as? String else { return nil }
            return Binder(id: id, name: name, createdAt: (d["createdAt"] as? NSNumber)?.doubleValue ?? 0, order: (d["order"] as? NSNumber)?.intValue ?? 0)
        }
        .sorted { ($0.order, $0.createdAt) < ($1.order, $1.createdAt) }
    }

    var mainBinderName: String {
        let n = (settings["mainBinderName"] as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
        return n.isEmpty ? "Main" : n
    }

    /// Main first, then your binders.
    var allBinders: [Binder] { [Binder(id: Binder.main, name: mainBinderName, createdAt: 0, order: -1)] + ownBinders }

    /// The binder a card counts in: its own when that binder exists, else Main.
    func binder(of h: Holding) -> UUID {
        guard let id = h.binderID, ownBinders.contains(where: { $0.id == id }) else { return Binder.main }
        return id
    }

    @discardableResult
    func createBinder(_ name: String) -> Binder? {
        let own = ownBinders
        guard own.count < Binder.maxCount, Binder.nameError(name, in: allBinders) == nil else { return nil }
        let b = Binder(id: UUID(), name: String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40)),
                       createdAt: Date().timeIntervalSince1970 * 1000, order: own.count)
        writeBinders(own + [b])
        return b
    }

    func renameBinder(_ id: UUID, to name: String) {
        let n = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        guard Binder.nameError(n, in: allBinders, except: id) == nil else { return }
        if id == Binder.main { setSetting("mainBinderName", n); return }
        writeBinders(ownBinders.map { var b = $0; if b.id == id { b.name = n }; return b })
    }

    /// Removes the binder from the list. The caller moves its cards to Main.
    func removeBinder(_ id: UUID) { writeBinders(ownBinders.filter { $0.id != id }) }

    private func writeBinders(_ list: [Binder]) {
        // Keep any fields on the stored entries that this app doesn't know about.
        let old = Dictionary(uniqueKeysWithValues: (settings["binders"] as? [[String: Any]] ?? []).compactMap { d in
            (d["id"] as? String).map { ($0.lowercased(), d) }
        })
        let raw: [[String: Any]] = list.map { b in
            var d = old[b.id.uuidString.lowercased()] ?? [:]
            d["id"] = b.id.uuidString.lowercased(); d["name"] = b.name; d["createdAt"] = b.createdAt; d["order"] = b.order
            return d
        }
        setSetting("binders", raw)
    }
}
