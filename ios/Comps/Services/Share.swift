import Foundation

/// Share links: a private link to a collection that anyone can open without an account (the
/// "share links" part of supabase/schema.sql). The website opens them at …/s/<code>; the app opens
/// comps://share/<code> (the website's "Open in the app" button) or a pasted link.
struct ShareSettings: Codable, Equatable {
    var token: String
    var title: String?
    var showValues: Bool
    var showTrade: Bool
    var hidden: [String]
    var views: Int
    var createdAt: Double
    /// Shown in Collectors. Nil until the database has the setting.
    var listed: Bool?
}

/// Someone who listed their link in Collectors.
struct Collector: Codable, Identifiable, Hashable {
    var token: String
    var title: String?
    var name: String?
    var handle: String?
    var area: String?
    var trader: Bool
    var cards: Int
    var uniq: Int
    var graded: Int
    var preview: [String]
    var updatedAt: Double?

    var id: String { token }
    var displayName: String { title ?? name ?? handle.map { "@\($0)" } ?? "A collector" }
    /// Only pictures on our card-image host (no card id here to rebuild from). SECURITY.md S2.
    var previewURLs: [URL] { preview.compactMap { ImageURL.others(cardID: "", $0) } }
}

struct SharedProfile: Codable {
    var title: String?
    var name: String?
    var handle: String?
    var area: String?
    var trader: Bool
    var cards: Int
    var unique: Int
    var graded: Int
    var updatedAt: Double?
    var showValues: Bool
    var showTrade: Bool

    var displayName: String { title ?? name ?? handle.map { "@\($0)" } ?? "A collector" }
}

/// A card behind a link (collection or trade list). `value` is filled in on this phone.
struct SharedCard: Codable, Identifiable, Hashable {
    var id: String?
    var kind: String?
    var cardId: String
    var name: String
    var setName: String?
    var number: String?
    var image: String?
    var variant: String?
    var grader: String?
    var grade: String?
    var condition: String?
    var language: String?
    var quantity: Int
    var customValue: Double?
    var addedAt: Double?
    var value: Double?

    var key: String { id ?? "\(kind ?? "")|\(cardId)|\(variant ?? "")|\(grader ?? "")|\(grade ?? "")|\(name)" }
    var imageURL: URL? { ImageURL.others(cardID: cardId, image) }
    var total: Double? { value.map { $0 * Double(quantity) } }
    var detail: String {
        [setName, number.map { "#\($0)" }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

@MainActor
enum ShareAPI {
    private static var account: Account { Account.shared }
    private static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }()

    /// The code in a pasted link or code ("…/s/<code>", "comps://share/<code>" or the code alone).
    nonisolated static func token(from text: String) -> String? {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard let r = s.range(of: "(?:^|/s/|share/)([a-f0-9]{32})(?:$|[^a-f0-9])", options: .regularExpression) else { return nil }
        return String(s[r].filter { $0.isHexDigit }.suffix(32))
    }

    static func url(_ token: String) -> URL { HostedData.current.baseURL.appendingPathComponent("s/\(token)") }

    // Your link
    static func mine() async throws -> ShareSettings? {
        let select = "collection_shares?revoked=eq.false&select=token,title,show_values,show_trade,hidden,views,created_at"
        // Without "listed" when the database doesn't have it yet, so sharing still works.
        let data: Data
        do { data = try await account.rest(select + ",listed") } catch { data = try await account.rest(select) }
        return try decoder.decode([ShareSettings].self, from: data).first
    }
    static func start() async throws -> ShareSettings? {
        _ = try await account.rest("rpc/share_collection", method: "POST", json: [String: Any]())
        return try await mine()
    }
    static func newLink() async throws -> ShareSettings? {
        _ = try await account.rest("rpc/stop_sharing", method: "POST", json: ["renew": true])
        return try await mine()
    }
    static func stop() async throws {
        _ = try await account.rest("rpc/stop_sharing", method: "POST", json: ["renew": false])
    }
    static func update(_ token: String, _ patch: [String: Any]) async throws {
        var body = patch
        body["updated_at"] = Int(Date().timeIntervalSince1970 * 1000)
        _ = try await account.rest("collection_shares?token=eq.\(token)", method: "PATCH", json: body)
    }

    // Collectors (signed in: being listed means other collectors can find you, not the open web)
    static func collectors(_ query: String, offset: Int = 0, limit: Int = 30) async throws -> [Collector] {
        let q = String(query.trimmingCharacters(in: .whitespaces).prefix(60))
        return try decoder.decode([Collector].self, from: try await account.rest("rpc/find_collectors", method: "POST", json: ["q": q, "lim": limit, "off": offset]))
    }

    // Someone's link (no account needed)
    static func profile(_ token: String) async throws -> SharedProfile? {
        let data = try await account.publicRPC("shared_profile", json: ["code": token])
        if String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) == "null" { return nil }
        return try decoder.decode(SharedProfile.self, from: data)
    }

    /// Every row, a page at a time (the server sends at most 1,000 per request).
    private static func all(_ fn: String, _ token: String) async throws -> [SharedCard] {
        var out: [SharedCard] = []
        for _ in 0..<100 {
            let page = try decoder.decode([SharedCard].self, from: try await account.publicRPC(fn, query: "?limit=1000&offset=\(out.count)", json: ["code": token]))
            if page.isEmpty { break }
            out += page
        }
        return out
    }
    static func cards(_ token: String) async throws -> [SharedCard] { try await all("shared_cards", token) }
    static func trade(_ token: String) async throws -> [SharedCard] { try await all("shared_trade", token) }

    /// The owner's own value when they set one, else today's market price from this phone's prices.
    static func withValues(_ cards: [SharedCard]) async -> [SharedCard] {
        await Catalog.shared.ensureLoaded()
        let answers = await Catalog.shared.prices(cards.map {
            Catalog.PriceQuery(id: $0.cardId, variant: $0.variant, grader: $0.grader, grade: $0.grade, condition: $0.condition ?? "NM")
        })
        var out = cards
        for i in out.indices {
            out[i].value = out[i].customValue ?? (out[i].language == "zh" ? nil : answers[i]?.value)
        }
        return out
    }
}
