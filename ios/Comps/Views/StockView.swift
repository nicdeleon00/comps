import SwiftUI

/// Which nearby stores have Pokémon card product, from the checks that run every 15 minutes.
/// The same screen as the website's Stock page.
@MainActor
struct StockView: View {
    private var model: StockModel { StockModel.shared }
    @AppStorage("stock.view") private var grouping = "store"
    @AppStorage("stock.chain") private var chain: String?
    /// 0 means as far as the checks reach.
    @AppStorage("stock.miles") private var miles = 0
    @AppStorage("stock.inStockOnly") private var inStockOnly = true
    @State private var query = ""
    /// Probably-not-there lines are hidden on every visit; this isn't remembered (docs/design/stock-doubt.md).
    @State private var showHidden = Screenshots.flag("-showHidden")
    /// The narrowing controls, open.
    @State private var filtering = Screenshots.flag("-filters")
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL

    /// The bar, the title and the stack belong to Market, which holds Deals and Stock (MarketView).
    var body: some View {
        content
            .navigationDestination(for: StockDoc.Store.self) { s in
                let chain = model.doc?.chains[s.chain]
                StockStoreView(store: s, chainName: chain?.name ?? s.chain, exact: chain?.exact ?? false,
                               names: Dictionary((model.doc?.products ?? []).map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a }),
                               // Today's lines for this store, so its page can't contradict the list
                               // that sent you there (docs/design/stock-doubt.md).
                               lines: Dictionary((model.doc?.stock ?? []).filter { $0.s == s.id }.map { ($0.p, $0) },
                                                 uniquingKeysWith: { a, _ in a }))
            }
            .task { await model.load() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { Task { await model.load() } }
            }
    }

    @ViewBuilder private var content: some View {
        if let doc = model.doc {
            list(doc)
        } else {
            switch model.phase {
            case .loading, .ready:
                ProgressView()
            case .notSetUp:
                ContentUnavailableView("Stock checks aren't on yet", systemImage: "storefront",
                                       description: Text("Once they are, this lists which stores near you have Pokémon cards, checked every 15 minutes."))
            case .failed:
                ContentUnavailableView {
                    Label("Couldn't load the stock list", systemImage: "wifi.slash")
                } description: {
                    Text("Check your connection. The last answer comes back as soon as it's reachable.")
                } actions: {
                    Button("Try again") { Task { await model.load(force: true) } }.buttonStyle(.bordered)
                }
            }
        }
    }

    private func list(_ doc: StockDoc) -> some View {
        let reach = max(5, Int(doc.radius.rounded()))
        let range = miles > 0 ? min(miles, reach) : reach
        let chosen = chain.flatMap { doc.chains[$0] == nil ? nil : $0 }
        let filter = StockFilter(chain: chosen, miles: Double(range), inStockOnly: inStockOnly, query: query.trimmingCharacters(in: .whitespaces),
                                 showHidden: showHidden)
        let hidden = Stock.hiddenCount(doc, filter)
        let stores = grouping == "store" ? Stock.byStore(doc, filter) : []
        let products = grouping == "store" ? [] : Stock.byProduct(doc, filter)
        let chains = doc.chains.sorted { $0.value.name < $1.value.name }
        let chips: [(String?, String)] = [(nil, "All stores")] + chains.map { (Optional($0.key), $0.value.name) }
        let failures: [String] = chains.filter { !$0.value.ok }.map { item in
            let reason = item.value.error.map { ": " + $0 } ?? ""
            return item.value.name + " couldn't be checked" + reason + "."
        }
        let checked = Date(timeIntervalSince1970: doc.updatedAt / 1000)
        let stale = Date().timeIntervalSince(checked) > 2 * 3600

        return List {
            // What was a four-control panel above the first store. It says what the list covers and
            // when it was last checked, which is the one thing here that isn't a control.
            VStack(alignment: .leading, spacing: 4) {
                Text("Pokémon cards at stores within \(range) miles. Checked \(checked.formatted(.relative(presentation: .named))).")
                    .foregroundStyle(stale ? Color.orange : Color.secondary)
                ForEach(failures, id: \.self) { message in
                    Label(message, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                }
            }
            .font(.footnote)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)

            if hidden > 0 && !(stores.isEmpty && products.isEmpty && !showHidden) {
                hiddenRow(hidden)
            }

            if grouping == "store" {
                ForEach(stores) { group in
                    Section { storeRows(group) }
                }
            } else {
                ForEach(products) { group in
                    Section { productRows(group) }
                }
            }

            if stores.isEmpty && products.isEmpty {
                if hidden > 0 && !showHidden {
                    // Everything nearby is doubted.
                    ContentUnavailableView {
                        Label("Nothing we'd trust within \(range) miles.", systemImage: "storefront")
                    } actions: {
                        Button("Show them") { withAnimation(.snappy) { showHidden = true } }.buttonStyle(.bordered)
                    }
                    .listRowBackground(Color.clear)
                } else {
                    ContentUnavailableView {
                        Label(filter.query.isEmpty ? "Nothing in stock within \(range) miles" : "No “\(filter.query)” in stock nearby", systemImage: "storefront")
                    } description: {
                        // Name the control, because it is behind a button now: an empty list with no
                        // visible filter on it is the one place hiding them could leave you stuck.
                        Text(active(reach) > 0 ? "Filters are narrowing this. Open them to widen the distance or take the store off."
                                               : "This list updates on its own every 15 minutes.")
                    }
                    .listRowBackground(Color.clear)
                }
            }
        }
        .listStyle(.insetGrouped)
        .safeAreaInset(edge: .top, spacing: 0) { band(reach) }
        .searchable(text: $query, prompt: "Find a product")
        .refreshable { await model.load(force: true) }
        .animation(.snappy, value: grouping)
        .animation(.snappy, value: inStockOnly)
        .sheet(isPresented: $filtering) { filters(reach: reach, chips: chips, chains: chains.count) }
    }

    /// How much is being held back from the list: settings that both narrow it and are away from
    /// their default. These are kept between visits, so the count is what stops one being set months
    /// ago and forgotten (see `FiltersButton`).
    ///
    /// `In stock only` is in neither state: on is its default, and off doesn't narrow the list, it
    /// widens it. Counting it off said something was being held back when the opposite was true.
    private func active(_ reach: Int) -> Int {
        var n = 0
        if miles > 0 && miles < reach { n += 1 }
        if chain != nil { n += 1 }
        return n
    }

    /// Whether `Reset` would do anything: anything away from its default, widening included. Not the
    /// same question as the count — with `In stock only` off and nothing else, the badge is empty but
    /// there is still something to put back.
    private func changed(_ reach: Int) -> Bool {
        active(reach) > 0 || !inStockOnly
    }

    /// `By store / By product` and the way into everything else.
    ///
    /// By store or by product changes what the list *is*, so it stays out here; distance, the store
    /// chain and `In stock only` only narrow it, so they are behind `Filters`. Searching stays in the
    /// bar above, because it is the one control used on every visit rather than set once and left
    /// (docs/design/navigation.md).
    private func band(_ reach: Int) -> some View {
        HStack(spacing: 10) {
            Picker("Group by", selection: $grouping) {
                Text("By store").tag("store")
                Text("By product").tag("product")
            }
            .pickerStyle(.segmented)
            FiltersButton(count: active(reach)) { filtering = true }
        }
        .padding(.horizontal, 16).padding(.vertical, 8)
        .background(.bar)
    }

    @ViewBuilder private func filters(reach: Int, chips: [(String?, String)], chains: Int) -> some View {
        FiltersSheet(changed: changed(reach), reset: { miles = 0; chain = nil; inStockOnly = true }) {
            Section {
                Picker("Distance", selection: Binding(get: { miles > 0 ? min(miles, reach) : reach }, set: { miles = $0 })) {
                    ForEach(Stock.radiusOptions(reach), id: \.self) { Text("\($0) miles").tag($0) }
                }
            } footer: {
                Text("The checks reach \(reach) miles.")
            }
            if chains > 1 {
                Section("Store") {
                    Picker("Store", selection: $chain) {
                        ForEach(chips, id: \.1) { Text($0.1).tag($0.0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
            }
            if grouping == "store" {
                Section {
                    Toggle("In stock only", isOn: $inStockOnly)
                } footer: {
                    Text("Off, stores you've seen product at show up even when they have none today.")
                }
            }
        }
    }

    // MARK: Rows

    @ViewBuilder private func storeRows(_ group: StockStoreGroup) -> some View {
        let s = group.store
        // The store's name opens its history; the distance stays visible.
        NavigationLink(value: s) {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(s.name).font(.headline)
                Text(subtitle(group.chainName, s)).font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Label(Stock.miles(s.distance) ?? "", systemImage: "mappin.and.ellipse")
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(.secondary)
        }
        }
        if group.items.isEmpty {
            Text("Nothing in stock at the last check.").font(.subheadline).foregroundStyle(.secondary)
        }
        ForEach(group.items) { line in
            Button { open(line.product.url) } label: {
                HStack(alignment: .top, spacing: 12) {
                    StockPicture(url: line.product.image, name: line.product.name)
                        .opacity(line.entry.doubted ? 0.6 : 1)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(line.product.name).font(.subheadline.weight(.semibold)).foregroundStyle(.primary).multilineTextAlignment(.leading)
                            .opacity(line.entry.doubted ? 0.6 : 1)
                        StockSince(entry: line.entry, exact: group.exact)
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 4) {
                        StockBadge(entry: line.entry)
                        if let price = line.product.price {
                            Text(Fmt.money(price)).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                        }
                    }
                }
                .opacity(line.entry.isIn ? 1 : 0.6)
            }
            .buttonStyle(.plain)
        }
    }

    @ViewBuilder private func productRows(_ group: StockProductGroup) -> some View {
        let p = group.product
        Button { open(p.url) } label: {
            HStack(spacing: 12) {
                StockPicture(url: p.image, name: p.name)
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.name).font(.headline).foregroundStyle(.primary).multilineTextAlignment(.leading)
                    Text([group.chainName, p.price.map { Fmt.money($0) }, "\(group.places.count) store\(group.places.count == 1 ? "" : "s")"].compactMap { $0 }.joined(separator: " · "))
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
        }
        .buttonStyle(.plain)
        ForEach(group.places) { place in
            Button { openMaps(group.chainName, place.store) } label: {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(place.store.name).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                            .opacity(place.entry.doubted ? 0.6 : 1)
                        StockSince(entry: place.entry, exact: group.exact)
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 4) {
                        StockBadge(entry: place.entry)
                        if let d = Stock.miles(place.store.distance) {
                            Text(d).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .buttonStyle(.plain)
        }
    }

    /// "249 hidden: probably not on the shelf."  [Show them]
    private func hiddenRow(_ n: Int) -> some View {
        HStack(spacing: 10) {
            Text("\(n.formatted()) hidden: probably not on the shelf.")
                .font(.subheadline).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            Button(showHidden ? "Hide them" : "Show them") { withAnimation(.snappy) { showHidden.toggle() } }
                .font(.subheadline)
                .buttonStyle(.bordered)
                .fixedSize()
        }
        .listRowBackground(Color.clear)
    }

    private func subtitle(_ chain: String, _ s: StockDoc.Store) -> String {
        var parts = [chain]
        if let n = s.number, !n.isEmpty { parts.append("#\(n)") }
        if let city = s.city, !city.isEmpty { parts.append(s.state.map { "\(city), \($0)" } ?? city) }
        return parts.joined(separator: " · ")
    }

    private func open(_ link: String?) {
        if let link, let url = URL(string: link) { openURL(url) }
    }

    private func openMaps(_ chain: String, _ s: StockDoc.Store) {
        let place = [chain, s.address, s.city, s.state, s.zip].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
        var parts = URLComponents(string: "https://maps.apple.com/")
        parts?.queryItems = [URLQueryItem(name: "q", value: place)]
        if let url = parts?.url { openURL(url) }
    }
}

/// "In stock", "Low stock", "3 on hand" or "Sold out", colored the same as on the website.
/// Shared with a store's own page, so one line never reads two ways in one app.
struct StockBadge: View {
    let entry: StockDoc.Entry

    var body: some View {
        // A doubted line, shown: a grey "Doubtful", no colour (the reason line says why).
        let color: Color = !entry.isIn || entry.doubted ? .secondary : entry.low == true ? .orange : .up
        Text(entry.doubted ? "Doubtful" : Stock.label(entry))
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(color.opacity(entry.isIn ? 0.14 : 0.1), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .fixedSize()
    }
}

/// Why a line isn't to be believed: the one reason from `rel`, or the standing count taken off it.
/// Nothing at all when the line is sound (docs/design/stock-doubt.md). No icon and no colour — the
/// words do the work. Shared with a store's own page.
struct StockReason: View {
    let entry: StockDoc.Entry

    /// The words, or nil when there is nothing to doubt.
    static func text(_ entry: StockDoc.Entry) -> String? {
        if let phantom = entry.phantom { return phantom.why ?? "A count this store never goes below" }
        if entry.doubted { return entry.rel?.why ?? "Probably not on the shelf" }
        return nil
    }

    var body: some View {
        if let why = Self.text(entry) {
            Text(why)
                .font(.footnote).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// When it came in or sold out, and up to three changes before that.
private struct StockSince: View {
    let entry: StockDoc.Entry
    let exact: Bool

    var body: some View {
        let earlier = Array((entry.log ?? []).dropLast().suffix(3).reversed()).filter { $0.count >= 2 }
        VStack(alignment: .leading, spacing: 2) {
            if entry.phantom != nil {
                // A count this store never goes below: say so instead of a time it "sold out".
                Text(entry.isIn ? "In stock since \(Stock.when(entry.since))" : "Counted, but not on the shelf")
                    .font(.caption).foregroundStyle(.secondary)
                StockReason(entry: entry)
            } else if entry.doubted {
                // The reason alone, in place of the "since" line.
                StockReason(entry: entry)
            } else {
                Text("\(entry.isIn ? "In stock since" : "Sold out") \(Stock.when(entry.since))")
                    .font(.caption).foregroundStyle(.secondary)
            }
            ForEach(earlier, id: \.self) { item in
                HStack(spacing: 6) {
                    Circle().fill(item[1] == 0 ? Color.secondary.opacity(0.5) : Color.up).frame(width: 6, height: 6)
                    Text("\(Stock.when(item[0])) · \(Stock.logLabel(item[1], exact: exact))")
                }
                .font(.caption).foregroundStyle(.tertiary)
            }
        }
        .monospacedDigit()
    }
}

private struct StockPicture: View {
    let url: String?
    let name: String

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(.tertiarySystemFill))
            if let url, let link = URL(string: url) {
                AsyncImage(url: link) { phase in
                    if let image = phase.image {
                        image.resizable().scaledToFit().background(Color.white)
                    } else {
                        initial
                    }
                }
            } else {
                initial
            }
        }
        .frame(width: 44, height: 44)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .accessibilityHidden(true)
    }

    private var initial: some View {
        Text(String(name.prefix(1))).font(.headline).foregroundStyle(.tertiary)
    }
}
