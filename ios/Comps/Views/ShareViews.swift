import SwiftUI
import SwiftData

// MARK: Your link

/// Make your share link, send it, choose what it shows, hide cards, start over or stop.
/// Also where you open a link someone sent you.
struct ShareSheetView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var account = Account.shared
    @State private var share: ShareSettings?
    @State private var loaded = false
    @State private var trader = false
    @State private var title = ""
    @State private var busy = false
    @State private var error: String?
    @State private var hiding = false
    @State private var confirm: String?
    @State private var pasted = ""
    @State private var opening: String?
    @State private var signingIn = false
    @State private var copied = false
    @State private var browsing = false

    var body: some View {
        NavigationStack {
            Form {
                if !account.isSignedIn && !Screenshots.on {
                    Section {
                        Text("Sign in first: your link shows the cards saved to your account, so it stays up to date as you scan.")
                        Button("Sign in") { signingIn = true }
                    }
                } else if !loaded {
                    Section { HStack { Spacer(); ProgressView(); Spacer() } }
                } else if let share {
                    linkSection(share)
                    settingsSection(share)
                    Section {
                        Button("New link") { confirm = "new" }.disabled(busy)
                        Button("Stop sharing", role: .destructive) { confirm = "stop" }.disabled(busy)
                    } footer: {
                        Text("A new link or stopping ends the old link right away.")
                    }
                } else {
                    Section {
                        Text("Make a private link to your collection. Anyone you send it to can see and search your cards, without an account.")
                        Label("They never see what you paid, your notes or your email.", systemImage: "lock")
                        Label("You choose whether values and your trade list show, and can hide cards.", systemImage: "eye.slash")
                        Label("Stop sharing or make a new link at any time.", systemImage: "link")
                    }
                    .font(.subheadline)
                    Section {
                        Button { Task { await run { try await ShareAPI.start() } } } label: {
                            HStack { Spacer(); if busy { ProgressView() } else { Text("Make my link").bold() }; Spacer() }
                        }
                        .disabled(busy)
                    }
                }
                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange) }
                }
                Section {
                    TextField("Paste a link someone sent you", text: $pasted)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    Button("Open their collection") { opening = ShareAPI.token(from: pasted) }
                        .disabled(ShareAPI.token(from: pasted) == nil)
                    Button { browsing = true } label: { Label("Browse collectors", systemImage: "person.2") }
                } header: {
                    Text("Open someone's collection")
                }
            }
            .navigationTitle("Share your collection")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task { await load() }
            .sheet(isPresented: $hiding) {
                if let share {
                    HideCardsPicker(hidden: Set(share.hidden)) { ids in Task { await set(["hidden": Array(ids)]) { $0.hidden = Array(ids) } } }
                }
            }
            .sheet(isPresented: $signingIn, onDismiss: { Task { await load() } }) { NavigationStack { SignInView() } }
            .fullScreenCover(isPresented: $browsing) { CollectorsView() }
            .fullScreenCover(item: Binding(get: { opening.map(SharedLink.init) }, set: { opening = $0?.token })) { link in
                SharedCollectionView(token: link.token)
            }
            .confirmationDialog(confirm == "new" ? "Make a new link?" : "Stop sharing?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }), titleVisibility: .visible) {
                if confirm == "new" {
                    Button("Make a new link") { Task { await run { try await ShareAPI.newLink() } } }
                } else {
                    Button("Stop sharing", role: .destructive) { Task { await run { try await ShareAPI.stop(); return nil } } }
                }
            } message: {
                Text("Your current link stops working right away.")
            }
        }
    }

    @ViewBuilder private func linkSection(_ share: ShareSettings) -> some View {
        let url = ShareAPI.url(share.token)
        Section {
            Text(url.absoluteString).font(.footnote.monospaced()).textSelection(.enabled).lineLimit(2)
            ShareLink(item: url, subject: Text("My Pokémon collection"), message: Text("Here's my Pokémon collection")) {
                Label("Send link", systemImage: "square.and.arrow.up")
            }
            Button {
                UIPasteboard.general.url = url
                copied = true
            } label: {
                Label(copied ? "Copied" : "Copy link", systemImage: copied ? "checkmark" : "doc.on.doc")
            }
        } header: {
            Text("Your link")
        } footer: {
            Text("Opened \(share.views) time\(share.views == 1 ? "" : "s"). It shows the cards in your account, and keeps up as you add more.")
        }
    }

    @ViewBuilder private func settingsSection(_ share: ShareSettings) -> some View {
        Section {
            TextField("Name on the page (optional)", text: $title)
                .onSubmit { Task { await set(["title": title.trimmingCharacters(in: .whitespaces).isEmpty ? NSNull() : title]) { $0.title = title } } }
            Toggle("Show values", isOn: Binding(get: { share.showValues }, set: { on in Task { await set(["show_values": on]) { $0.showValues = on } } }))
            if trader {
                Toggle("Show my trade list", isOn: Binding(get: { share.showTrade }, set: { on in Task { await set(["show_trade": on]) { $0.showTrade = on } } }))
            }
            if share.listed != nil {
                let named = trader || !(share.title ?? "").isEmpty || !title.trimmingCharacters(in: .whitespaces).isEmpty
                Toggle(isOn: Binding(get: { share.listed ?? false }, set: { on in
                    let name = title.trimmingCharacters(in: .whitespaces)
                    // A name typed but not yet saved goes with it, so the listing has a name.
                    let addTitle = on && !name.isEmpty && name != share.title
                    let patch: [String: Any] = addTitle ? ["listed": on, "title": name] : ["listed": on]
                    Task { await set(patch) { $0.listed = on; if addTitle { $0.title = name } } }
                })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Show me in Collectors")
                        Text(named ? "Anyone can find your link and look through your cards." : "Add a name on the page first.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                .disabled(!(share.listed ?? false) && !named)
            }
            Button { hiding = true } label: {
                HStack {
                    Text("Hidden cards").foregroundStyle(.primary)
                    Spacer()
                    Text(share.hidden.isEmpty ? "None" : "\(share.hidden.count)").foregroundStyle(.secondary)
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                }
            }
        } header: {
            Text("What it shows")
        } footer: {
            Text("Values are today's market prices, and your own value on cards that have one.")
        }
    }

    private func load() async {
        if Screenshots.on {
            share = ShareSettings(token: String(repeating: "ab", count: 16), title: nil, showValues: true, showTrade: true, hidden: [], views: 12, createdAt: 0, listed: true)
            trader = true
            loaded = true
            return
        }
        guard account.isSignedIn else { loaded = true; return }
        do {
            share = try await ShareAPI.mine()
            title = share?.title ?? ""
            trader = (try? await TradeAPI.myProfile()) != nil
            error = nil
        } catch {
            self.error = friendly(error)
        }
        loaded = true
    }

    private func run(_ action: () async throws -> ShareSettings?) async {
        busy = true
        defer { busy = false }
        do {
            share = try await action()
            title = share?.title ?? ""
            copied = false
            error = nil
        } catch {
            self.error = friendly(error)
        }
    }

    private func set(_ patch: [String: Any], _ apply: (inout ShareSettings) -> Void) async {
        guard var s = share else { return }
        apply(&s)
        share = s
        do { try await ShareAPI.update(s.token, patch) } catch { self.error = friendly(error) }
    }

    private func friendly(_ error: Error) -> String {
        let raw = error.localizedDescription
        return raw.range(of: "relation|does not exist|schema cache|function", options: [.regularExpression, .caseInsensitive]) != nil
            ? "Sharing isn't available yet. Check back soon." : raw
    }
}

struct SharedLink: Identifiable, Hashable { let token: String; var id: String { token } }

/// Choose cards to leave out of your link.
private struct HideCardsPicker: View {
    let hidden: Set<String>
    var onDone: (Set<String>) -> Void
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @State private var picked: Set<String> = []
    @State private var query = ""

    var body: some View {
        let words = query.lowercased().split(separator: " ").map(String.init)
        let shown = holdings
            .filter { h in words.allSatisfy { "\(h.name) \(h.setName ?? "") \(h.number ?? "")".lowercased().contains($0) } }
            .sorted { a, b in
                let pa = picked.contains(a.id.uuidString.lowercased()), pb = picked.contains(b.id.uuidString.lowercased())
                return pa != pb ? pa : (a.totalValue ?? 0) > (b.totalValue ?? 0)
            }
        NavigationStack {
            List(shown) { h in
                let id = h.id.uuidString.lowercased()
                Button {
                    if picked.contains(id) { picked.remove(id) } else { picked.insert(id) }
                } label: {
                    HStack(spacing: 12) {
                        CardImage(url: ImageURL.resolve(h.imageURL), name: h.name, game: h.gameKind, corner: 4).frame(width: 36)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(h.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                            Text(h.subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        }
                        Spacer()
                        Image(systemName: picked.contains(id) ? "eye.slash.fill" : "eye")
                            .foregroundStyle(picked.contains(id) ? Color.orange : Color.secondary)
                    }
                }
                .buttonStyle(.plain)
            }
            .listStyle(.plain)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search your cards")
            .navigationTitle("\(picked.count) hidden")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { onDone(picked); dismiss() }.bold() }
            }
            .onAppear { picked = hidden }
        }
    }
}

// MARK: Someone's collection

/// A collection someone shared: totals, search, filter, sort, their trade list.
struct SharedCollectionView: View {
    let token: String
    @Environment(\.dismiss) private var dismiss
    @State private var profile: SharedProfile?
    @State private var cards: [SharedCard] = []
    @State private var trade: [SharedCard] = []
    @State private var state: Phase = .loading
    @State private var tab = "collection"
    @State private var query = ""
    @State private var filter = "all"
    @State private var sort = "value"
    @State private var trader: Trader?
    @State private var me: Trader?

    enum Phase { case loading, ready, gone, failed }

    private var source: [SharedCard] { tab == "collection" ? cards : trade.filter { $0.kind == tab } }
    private var shown: [SharedCard] {
        let words = query.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased().split(separator: " ").map(String.init)
        var list = source
        if filter != "all" { list = list.filter { ($0.grader != nil) == (filter == "graded") } }
        if !words.isEmpty {
            list = list.filter { c in
                let n = (c.number ?? "").lowercased()
                let hay = "\(c.name) \(c.setName ?? "") \(n) #\(n) \(n.drop { $0 == "0" }) \(c.grader ?? "") \(c.grade ?? "") \(c.grader == nil ? "raw" : "graded")"
                    .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
                return words.allSatisfy { hay.contains($0) }
            }
        }
        switch sort {
        case "name": return list.sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
        case "number": return list.sorted { ($0.setName ?? "") != ($1.setName ?? "") ? ($0.setName ?? "") < ($1.setName ?? "") : MasterSet.numberLess($0.number ?? "", $1.number ?? "") }
        case "recent": return list.sorted { ($0.addedAt ?? 0) > ($1.addedAt ?? 0) }
        default: return list.sorted { ($0.total ?? -1) > ($1.total ?? -1) }
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                switch state {
                case .loading: ProgressView()
                case .gone:
                    ContentUnavailableView("This link no longer works", systemImage: "link.badge.plus",
                                           description: Text("The collector stopped sharing it or made a new link. Ask them to send the new one."))
                case .failed:
                    ContentUnavailableView("Couldn't open this collection", systemImage: "wifi.slash", description: Text("Check your connection and try again."))
                case .ready:
                    if let profile { list(profile) }
                }
            }
            .navigationTitle(profile?.displayName ?? "Shared collection")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    ShareLink(item: ShareAPI.url(token)) { Image(systemName: "square.and.arrow.up") }
                }
            }
            .navigationDestination(for: SharedCard.self) { c in CardDetailView(cardID: c.cardId) }
            .navigationDestination(for: Trader.self) { t in TraderView(trader: t, me: me) }
        }
        .task { await load() }
    }

    private func list(_ p: SharedProfile) -> some View {
        let shownCards = shown
        let total = cards.reduce(0) { $0 + ($1.total ?? 0) }
        return List {
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 14) {
                        Circle().fill(LinearGradient(colors: [.accentColor, .purple], startPoint: .topLeading, endPoint: .bottomTrailing))
                            .frame(width: 56, height: 56)
                            .overlay(Text(String(p.displayName.drop { $0 == "@" }.prefix(1)).uppercased()).font(.title2.bold()).foregroundStyle(.white))
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Shared collection").font(.caption.weight(.semibold)).foregroundStyle(Color.accentColor)
                            Text(p.displayName).font(.title2.bold()).lineLimit(1)
                            let line = [p.title != nil ? p.handle.map { "@\($0)" } : nil, p.area].compactMap { $0 }.joined(separator: " · ")
                            if !line.isEmpty { Text(line).font(.subheadline).foregroundStyle(.secondary) }
                        }
                    }
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                        if p.showValues { StatTile(title: "Value", value: Fmt.money(total), note: "today's prices") }
                        StatTile(title: "Cards", value: p.cards.formatted())
                        StatTile(title: "Unique", value: p.unique.formatted())
                        StatTile(title: "Graded", value: p.graded.formatted())
                    }
                    if let trader, me != nil, me?.userId != trader.userId {
                        NavigationLink(value: trader) { Label("Make an offer", systemImage: "arrow.left.arrow.right") }
                            .buttonStyle(.borderedProminent)
                    }
                }
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
            }

            Section {
                let haves = trade.filter { $0.kind == "have" }.count, wants = trade.filter { $0.kind == "want" }.count
                if p.showTrade && (haves > 0 || wants > 0) {
                    Picker("Show", selection: $tab) {
                        Text("Collection").tag("collection")
                        if haves > 0 { Text("For trade (\(haves))").tag("have") }
                        if wants > 0 { Text("Wants (\(wants))").tag("want") }
                    }
                    .pickerStyle(.segmented)
                }
                HStack(spacing: 10) {
                    Picker("Filter", selection: $filter) {
                        Text("All").tag("all")
                        Text("Raw").tag("raw")
                        Text("Graded").tag("graded")
                    }
                    .pickerStyle(.segmented)
                    Menu {
                        Picker("Sort", selection: $sort) {
                            if p.showValues { Text("Value").tag("value") }
                            Text("Name").tag("name")
                            Text("Set & number").tag("number")
                            if tab == "collection" { Text("Recently added").tag("recent") }
                        }
                    } label: {
                        Image(systemName: "arrow.up.arrow.down").frame(width: 34, height: 30)
                            .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .accessibilityLabel("Sort")
                }
                .listRowSeparator(.hidden)
            } footer: {
                if !query.isEmpty || filter != "all" {
                    let n = shownCards.reduce(0) { $0 + $1.quantity }
                    let v = shownCards.reduce(0) { $0 + ($1.total ?? 0) }
                    Text("\(n) card\(n == 1 ? "" : "s") found\(p.showValues && v > 0 ? " · \(Fmt.money(v))" : "")")
                }
            }

            Section {
                if shownCards.isEmpty {
                    Text(query.isEmpty && filter == "all" ? "Nothing here." : "No cards match. Try fewer words, or the card number.").foregroundStyle(.secondary)
                }
                ForEach(shownCards, id: \.key) { c in
                    NavigationLink(value: c) { SharedCardRow(card: c, showValue: p.showValues) }
                }
            } footer: {
                Text(p.showValues ? "Values are today's market prices, or the collector's own value." : "The collector chose not to share values.")
            }
        }
        .listStyle(.insetGrouped)
        .searchable(text: $query, prompt: "Search \(p.displayName.replacingOccurrences(of: "@", with: ""))'s cards")
        .refreshable { await load() }
    }

    private func load() async {
        if Screenshots.on {
            let sample = Screenshots.sampleShared()
            profile = sample.0
            cards = await ShareAPI.withValues(sample.1)
            trade = sample.2
            state = .ready
            return
        }
        do {
            guard let p = try await ShareAPI.profile(token) else { state = .gone; return }
            profile = p
            if !p.showValues { sort = "name" }
            async let list = ShareAPI.cards(token)
            async let tradeList = p.showTrade ? ShareAPI.trade(token) : []
            let raw = try await list
            cards = p.showValues ? await ShareAPI.withValues(raw) : raw
            let t = (try? await tradeList) ?? []
            trade = p.showValues ? await ShareAPI.withValues(t) : t
            state = .ready
            if p.trader, let handle = p.handle, Account.shared.isSignedIn {
                trader = try? await TradeAPI.trader(handle: handle)
                me = try? await TradeAPI.myProfile()
            }
        } catch {
            if profile == nil { state = .failed }
        }
    }
}

private struct SharedCardRow: View {
    let card: SharedCard
    let showValue: Bool

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: card.imageURL, name: card.name, game: .pokemon, corner: 4).frame(width: 42)
                .chineseBanner(card.language == "zh")
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(card.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                    if card.quantity > 1 { Text("×\(card.quantity)").font(.caption.weight(.semibold)).foregroundStyle(.secondary) }
                }
                Text(card.detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                if let g = card.grader { GradeBadge(grader: g, grade: card.grade ?? "") }
            }
            Spacer(minLength: 6)
            if showValue {
                VStack(alignment: .trailing, spacing: 1) {
                    Text(Fmt.money(card.total)).font(.subheadline.weight(.semibold)).monospacedDigit()
                    if card.quantity > 1, let v = card.value { Text("\(Fmt.money(v)) each").font(.caption2).foregroundStyle(.secondary) }
                }
            }
        }
    }
}
