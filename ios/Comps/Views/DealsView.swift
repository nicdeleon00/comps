import SwiftUI

@MainActor
struct DealsView: View {
    @State private var tab: Pane = {
        switch Screenshots.value("-pane") {
        case "marketplace": return .marketplace
        case "watching": return .watching
        default: return .undervalued
        }
    }()
    /// The narrowing controls, open.
    @State private var filtering = Screenshots.flag("-filters")
    @State private var kind: String? = nil
    @State private var sort = "profit"
    @State private var allDeals: [Deal] = []
    @State private var allSpreads: [Spread] = []
    @State private var market: [MarketListing] = []
    @State private var marketDealsOnly = true
    @State private var loading = false
    @State private var error: String?
    /// Watched cards with today's price for the watched printing (the Watching pane).
    @State private var watched: [WatchedCard] = []

    enum Pane: String, CaseIterable { case undervalued = "Undervalued", watching = "Watching", grading = "Raw → Graded", marketplace = "Marketplace" }
    /// Raw → Graded is switched off for now (the Open TCG API has no graded prices). Its code stays: add `.grading` back here.
    private static let panes: [Pane] = [.undervalued, .watching, .marketplace]

    private static let allKinds: [(String?, String)] = [(nil, "All"), ("listing", "Live listings"), ("dip", "Dips"), ("ask", "Low asks")]

    /// A kind with nothing under it is not a filter, it's a dead end: tapping it shows an empty
    /// page and leaves you wondering what you broke. So a kind only appears once something is
    /// there. Both of the quiet ones come back by themselves — dips once the price source has ten
    /// days of history, live listings the day eBay credentials are set. The one you are already on
    /// stays whatever it holds, or the bar would shuffle under your finger as the page loads.
    private var kinds: [(String?, String)] {
        let present = Set(allDeals.map(\.kind))
        return Self.allKinds.filter { $0.0 == nil || $0.0 == kind || present.contains($0.0!) }
    }

    /// The bar, the title and the stack belong to Market, which holds Deals and Stock (see
    /// MarketView): two stacks inside one tab is what put a control strip above the navigation bar.
    var body: some View {
        content
            .navigationDestination(for: CardSummary.self) { c in CardDetailView(cardID: c.id, preview: c) }
    }

    /// Which list you are looking at, the way to put it in a different order, and the way into
    /// everything that narrows it.
    ///
    /// One row. The pane picker changes what the list *is*, so it stays out here; the deal kinds and
    /// `Under value` only narrow it, so they are behind `Filters`; and the order is a menu, as it is
    /// on Collection and Sets (docs/design/navigation.md).
    private var controls: some View {
        HStack(spacing: 10) {
            Picker("View", selection: $tab) { ForEach(Self.panes, id: \.self) { Text($0.rawValue).tag($0) } }
                .pickerStyle(.segmented)
            if tab == .grading {
                Menu {
                    Picker("Sort", selection: $sort) {
                        Text("Profit").tag("profit")
                        Text("ROI").tag("roi")
                        Text("Multiple").tag("multiple")
                        Text("Break-even").tag("breakEven")
                    }
                } label: {
                    Image(systemName: "arrow.up.arrow.down")
                        .font(.subheadline.weight(.semibold))
                        .frame(minWidth: 34, minHeight: 30)
                        .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                }
                .accessibilityLabel("Sort")
            }
            // Watching is your own list of cards; there is nothing on it to narrow, and a button that
            // opens an empty sheet is worse than no button.
            if tab != .watching {
                FiltersButton(count: activeFilters) { filtering = true }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .background(.bar)
    }

    /// How much is being held back from this pane: settings that both narrow it and are away from
    /// their default (see `FiltersButton`).
    ///
    /// Marketplace is always 0, and that is the right answer rather than a gap. `Under value only` is
    /// on by default, so on is not something you set; off shows *more* listings, not fewer. Either
    /// way nothing is being held back that you chose to hold back.
    private var activeFilters: Int {
        switch tab {
        case .undervalued, .grading: kind == nil ? 0 : 1
        case .marketplace, .watching: 0
        }
    }

    /// Whether `Reset` would do anything: anything away from its default, widening included. A wider
    /// question than the count, so Marketplace can still put `Under value only` back.
    private var changedFilters: Bool {
        activeFilters > 0 || !marketDealsOnly
    }

    @ViewBuilder private var filters: some View {
        FiltersSheet(changed: changedFilters, reset: { kind = nil; marketDealsOnly = true }) {
            switch tab {
            case .marketplace:
                Section {
                    Toggle("Under value only", isOn: $marketDealsOnly)
                } footer: {
                    Text("Off, every priced listing shows, not only the ones below what the card is worth.")
                }
            default:
                Section("Kind") {
                    Picker("Kind", selection: $kind) {
                        ForEach(kinds, id: \.1) { Text($0.1).tag($0.0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
            }
        }
    }

    private var content: some View {
        List {
            if let error {
                Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange).font(.footnote)
            }

            Section {
                switch tab {
                case .watching:
                    ForEach(watched) { w in
                        NavigationLink(value: w.card) { WatchRow(watched: w) }
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) { Watchlist.shared.stopWatching(w.card.id) } label: { Label("Stop watching", systemImage: "star.slash") }
                            }
                    }
                case .undervalued:
                    ForEach(shownDeals.prefix(150)) { d in
                        NavigationLink(value: d.card) { DealRow(deal: d) }
                    }
                case .grading:
                    ForEach(shownSpreads.prefix(150)) { s in
                        NavigationLink(value: s.card) { SpreadRow(spread: s) }
                    }
                case .marketplace:
                    ForEach(shownMarket.prefix(200)) { l in
                        if let card = l.card {
                            NavigationLink(value: card) { MarketRow(listing: l) }
                        } else {
                            MarketRow(listing: l)
                        }
                    }
                }
                if tab == .watching {
                    if Watchlist.shared.items.isEmpty {
                        ContentUnavailableView("Nothing watched yet", systemImage: "star",
                                               description: Text("Tap the star on a card to watch it and set a target price."))
                            .listRowSeparator(.hidden)
                    }
                } else if !loading && isEmpty && error == nil {
                    Text(emptyText).font(.subheadline).foregroundStyle(.secondary)
                }
            }
        }
        .listStyle(.plain)
        .safeAreaInset(edge: .top, spacing: 0) { controls }
        .overlay { if loading && isEmpty { ProgressView() } }
        .refreshable { await load() }
        .task(id: tab.rawValue) { await load() }
        .task(id: Watchlist.shared.items.map(\.id)) { await loadWatched() }
        .sheet(isPresented: $filtering) { filters }
    }

    private var shownMarket: [MarketListing] {
        let live = market.filter { $0.status != "sold" }
        let xs = marketDealsOnly ? live.filter(\.isDeal) : live
        // Most money saved first.
        return xs.sorted { (($0.value ?? 0) - $0.price) > (($1.value ?? 0) - $1.price) }
    }

    private var isEmpty: Bool {
        switch tab {
        case .undervalued: shownDeals.isEmpty
        case .watching: watched.isEmpty
        case .grading: shownSpreads.isEmpty
        case .marketplace: shownMarket.isEmpty
        }
    }

    private var emptyText: String {
        switch tab {
        // Both of these name the control that is holding the list back, because it is behind a
        // button now: an empty list with no filter in sight is the one place hiding them could leave
        // you stuck.
        case .undervalued: kind == nil ? "Nothing under value right now."
                                       : "Nothing under value of that kind right now. Filters has the others."
        case .watching: "Nothing watched yet."
        case .grading: "No profitable spreads yet. Graded prices fill in a little more every day."
        case .marketplace: marketDealsOnly && !market.isEmpty
            ? "Nothing under value on Marketplace right now. Filters can show every priced listing."
            : "No Marketplace listings yet. They come from the Comps extension for Chrome: get it from Deals → Marketplace on the website."
        }
    }

    private var shownDeals: [Deal] {
        // Live listings leave Jumbo cards out: our listing filters drop Jumbo titles, so a match would be the wrong size (docs/design/jumbo.md).
        let xs = allDeals.filter { $0.kind != "listing" || !Jumbo.isJumbo(setName: $0.card.setName) }
        guard let kind else { return xs }
        return xs.filter { $0.kind == kind }
    }

    private var shownSpreads: [Spread] {
        // No honest graded price exists for Jumbo cards, so they stay out of Raw to Graded.
        let xs = allSpreads.filter { $0.profit > 0 && !Jumbo.isJumbo(setName: $0.card.setName) }
        switch sort {
        case "roi": return xs.sorted { $0.roi > $1.roi }
        case "multiple": return xs.sorted { $0.multiple > $1.multiple }
        case "breakEven": return xs.sorted { ($0.breakEven ?? 9) < ($1.breakEven ?? 9) }
        default: return xs.sorted { $0.profit > $1.profit }
        }
    }

    /// Today's price for each watched card's printing, from the on-phone catalog.
    private func loadWatched() async {
        await Catalog.shared.ensureLoaded()
        var out: [WatchedCard] = []
        for item in Watchlist.shared.items {
            guard let card = await Catalog.shared.card(id: item.cardId) else { continue }
            let variants = await Catalog.shared.variants(id: item.cardId)
            let price = (variants.first { $0.variant == item.variant } ?? variants.first)?.price ?? card.price
            out.append(WatchedCard(card: card, price: price, target: item.target, alert: item.alert))
        }
        watched = out
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            switch tab {
            case .undervalued:
                let d = try await HostedData.current.deals()
                withAnimation(.snappy) { allDeals = d }
            case .grading:
                let s = try await HostedData.current.spreads()
                withAnimation(.snappy) { allSpreads = s }
            case .marketplace:
                let m = try await Marketplace.listings()
                withAnimation(.snappy) { market = m }
            // Watching is built on the phone from the watchlist and the catalog (loadWatched), so
            // there is nothing to fetch.
            case .watching:
                break
            }
            error = nil
        } catch {
            self.error = "Couldn't load deals: \(error.localizedDescription)"
        }
    }
}

private struct DealRow: View {
    let deal: Deal
    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: deal.card.imageURL, name: deal.card.name, game: deal.card.gameKind).frame(width: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(deal.card.name).font(.body.weight(.semibold)).lineLimit(1)
                Text(deal.reason).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                HStack(spacing: 6) {
                    Text(deal.kindLabel).font(.caption2.weight(.semibold)).foregroundStyle(.tint)
                    if let g = deal.data.grader, let gr = deal.data.grade { GradeBadge(grader: g, grade: gr) }
                }
            }
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 3) {
                Text(Fmt.money(deal.price)).font(.body.weight(.semibold).monospacedDigit())
                Text("−\(Fmt.percent(deal.discount, signed: false))").font(.caption.weight(.bold).monospacedDigit()).foregroundStyle(Color.up)
                Text("worth \(Fmt.money(deal.value))").font(.caption2).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }
}

private struct SpreadRow: View {
    let spread: Spread
    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: spread.card.imageURL, name: spread.card.name, game: spread.card.gameKind).frame(width: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(spread.card.name).font(.body.weight(.semibold)).lineLimit(1)
                Text(spread.card.subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                Text("\(Fmt.money(spread.raw)) → 10: \(Fmt.money(spread.psa10))").font(.caption.monospacedDigit()).foregroundStyle(.secondary)
            }
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 3) {
                Text(Fmt.signedMoney(spread.profit)).font(.body.weight(.semibold).monospacedDigit()).foregroundStyle(spread.profit >= 0 ? Color.up : Color.down)
                Text(Fmt.multiple(spread.multiple)).font(.caption.weight(.semibold))
                Text(spread.breakEven.map { $0 <= 0.005 ? "no 10 needed" : "needs \(Int(($0 * 100).rounded()))% 10s" } ?? "never profitable")
                    .font(.caption2).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }
}

/// A watched card with today's raw Near Mint price for its printing.
struct WatchedCard: Identifiable {
    let card: CardSummary
    let price: Double?
    let target: Double?
    let alert: Bool
    var id: String { card.id }
    /// The market price is at or under the target (both real).
    var atTarget: Bool { if let price, let target { price <= target } else { false } }
}

/// A row in Deals → Watching: price, target, "At target" and the alert bell.
struct WatchRow: View {
    let watched: WatchedCard

    var body: some View {
        CardRow(card: watched.card) {
            VStack(alignment: .trailing, spacing: 3) {
                HStack(spacing: 5) {
                    if watched.alert {
                        Image(systemName: "bell.fill").font(.system(size: 12)).foregroundStyle(.secondary)
                            .accessibilityLabel("Alert on")
                    }
                    Text(watched.price.map { Fmt.money($0) } ?? "No price yet")
                        .font(.subheadline.weight(.semibold)).monospacedDigit()
                }
                Text(watched.target.map { "Target \(Fmt.money($0))" } ?? "No target")
                    .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                if watched.atTarget {
                    Text("At target")
                        .font(.caption2.weight(.bold)).foregroundStyle(.tint)
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
