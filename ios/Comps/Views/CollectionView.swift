import SwiftUI
import SwiftData
import Charts
import UniformTypeIdentifiers

@MainActor
struct CollectionView: View {
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }, sort: \Holding.updatedAt, order: .reverse) private var holdings: [Holding]
    @Query(sort: \ValueSnapshot.day) private var snapshots: [ValueSnapshot]

    @State private var filter: Filter = .all
    @State private var sort: Sort = .value
    @State private var refreshing = false
    @State private var editing: Holding?
    @State private var path = NavigationPath()
    @State private var query = ""
    @AppStorage("collection.layout") private var layoutRaw = Layout.list.rawValue
    /// Screenshot mode opens Master Sets straight away ("-tab masterSets").
    @State private var showMasterSets = Screenshots.value("-tab") == "masterSets"
    @State private var sharing = Screenshots.flag("-shareSheet")
    @State private var exported: SharedFile?
    @State private var exportFailed = false
    @State private var fillingPaid = false
    @State private var picking = false
    @State private var importing: ImportFile?
    /// One toast for this screen: "Added 398 cards…" or "Saved what you paid for 6 cards."
    @State private var toast: String?
    /// "all" or a binder id, remembered (docs/design/binders.md).
    @AppStorage("collection.binder") private var binderRaw = "all"
    @State private var binderSheet: BinderSheetMode?
    @State private var deleting: Binder?
    private var watch: Watchlist { .shared }
    var onScan: () -> Void

    enum Filter: String, CaseIterable { case all = "All", raw = "Raw", graded = "Graded" }
    enum Sort: String, CaseIterable { case value = "Value", gain = "Profit", recent = "Recent", name = "Name", number = "Set & number" }
    enum Layout: String { case list, grid }

    private var layout: Layout { Layout(rawValue: layoutRaw) ?? .list }
    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }

    /// Every word has to appear in the card's name, set, number, grade or printing.
    private func matches(_ h: Holding, _ words: [String]) -> Bool {
        let number = (h.number ?? "").lowercased()
        let hay = [h.name, h.setName ?? "", number, "#\(number)", String(number.drop { $0 == "0" }), h.isChinese ? "chinese" : "",
                   h.grader.map { "\($0) \(h.grade ?? "")" } ?? "raw \(h.condition)", h.variant.map(VariantName.label) ?? ""]
            .joined(separator: " ").lowercased()
        return words.allSatisfy { hay.contains($0) }
    }

    /// The binder being viewed; nil is All. A binder that no longer exists falls back to All.
    private var binder: Binder? {
        guard binderRaw != "all", let id = UUID(uuidString: binderRaw) else { return nil }
        return watch.allBinders.first { $0.id == id }
    }

    /// The cards in the binder being viewed (everything when All).
    private var scoped: [Holding] {
        guard let b = binder else { return holdings }
        return holdings.filter { watch.binder(of: $0) == b.id }
    }

    private var visible: [Holding] {
        let words = query.lowercased().split(separator: " ").map(String.init)
        let list = scoped.filter { (filter == .all || (filter == .graded) == $0.isGraded) && (words.isEmpty || matches($0, words)) }
        switch sort {
        case .value: return list.sorted { ($0.totalValue ?? 0) > ($1.totalValue ?? 0) }
        case .gain: return list.sorted { ($0.gain ?? -.infinity) > ($1.gain ?? -.infinity) }
        case .recent: return list.sorted { $0.createdAt > $1.createdAt }
        case .name: return list.sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
        case .number:
            return list.sorted {
                ($0.setName ?? "") != ($1.setName ?? "")
                    ? ($0.setName ?? "").localizedCompare($1.setName ?? "") == .orderedAscending
                    : MasterSet.numberLess($0.number ?? "", $1.number ?? "")
            }
        }
    }

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if holdings.isEmpty {
                    ContentUnavailableView {
                        Label("No cards yet", systemImage: "square.stack.3d.up")
                    } description: {
                        Text("Scan a stack of cards and watch your collection's value add up.")
                    } actions: {
                        Button("Scan cards", action: onScan).buttonStyle(.borderedProminent)
                        Button("Import from a file") { picking = true }
                    }
                } else if layout == .grid {
                    grid
                } else {
                    list
                }
            }
            .navigationTitle("Collection")
            .searchable(text: $query, prompt: "Search your cards")
            .toolbar {
                ToolbarItemGroup(placement: .topBarLeading) {
                    Button { path.append(HistoryRoute.all) } label: { Image(systemName: "clock.arrow.circlepath") }
                        .accessibilityLabel("History")
                    Button { showMasterSets = true } label: { Image(systemName: "checklist") }
                        .accessibilityLabel("Master Sets")
                    Menu {
                        Button { sharing = true } label: { Label("Share your collection", systemImage: "link") }
                        Button { picking = true } label: { Label("Import from file", systemImage: "square.and.arrow.down") }
                        if !holdings.isEmpty {
                            Button {
                                if let url = CSVExport.write(holdings) { exported = SharedFile(url: url) } else { exportFailed = true }
                            } label: { Label("Export as CSV", systemImage: "square.and.arrow.up") }
                        }
                    } label: { Image(systemName: "ellipsis.circle") }
                        .accessibilityLabel("More")
                }
            }
            .topBarButtons(first: true)
            .navigationDestination(for: Holding.self) { h in CardDetailView(cardID: h.cardID, holding: h) }
            .navigationDestination(for: HistoryRoute.self) { route in
                switch route {
                case .all: HistoryView()
                case let .session(ids, start): HistorySessionView(ids: ids, start: start)
                }
            }
            .task {
                // Screenshot mode opens a graded card's page ("-detail") the way a tap would.
                if Screenshots.flag("-detail") {
                    try? await Task.sleep(for: .seconds(6))
                    if let h = holdings.first(where: \.isGraded) ?? holdings.first { path.append(h) }
                    return
                }
                // Screenshot mode opens History the way taps would.
                guard Screenshots.flag("-history") else { return }
                try? await Task.sleep(for: .seconds(6))
                path.append(HistoryRoute.all)
                guard Screenshots.flag("-session") else { return }
                try? await Task.sleep(for: .seconds(2))
                if let s = AddHistory.sessions(holdings).first { path.append(HistoryRoute(s)) }
            }
            .refreshable { await refresh() }
            .sheet(item: $editing) { h in HoldingEditor(holding: h) }
            .sheet(item: $binderSheet) { mode in
                BinderSheet(mode: mode) { created in if let created { binderRaw = created.id.uuidString } }
            }
            .confirmationDialog(deleteTitle,
                                isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
                Button("Delete binder", role: .destructive) { if let b = deleting { delete(b) }; deleting = nil }
                Button("Cancel", role: .cancel) { deleting = nil }
            }
            .fullScreenCover(isPresented: $showMasterSets) { MasterSetsView(inSheet: true) }
            .sheet(isPresented: $sharing) { ShareSheetView() }
            .sheet(item: $exported) { file in ActivitySheet(items: [file.url]).ignoresSafeArea() }
            .alert("We couldn't save the file. Try again.", isPresented: $exportFailed) { Button("OK", role: .cancel) {} }
            .sheet(isPresented: $fillingPaid) {
                PaidFillSheet { n in
                    guard n > 0 else { return }
                    withAnimation(.snappy) { toast = "Saved what you paid for \(n) card\(n == 1 ? "" : "s")." }
                    Task { try? await Task.sleep(for: .seconds(3)); withAnimation(.easeOut) { toast = nil } }
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.commaSeparatedText, .plainText]) { result in
                importing = ImportFile.read(result)
            }
            .sheet(item: $importing) { file in
                ImportSheet(text: file.text, failure: file.failure) { added in
                    guard added > 0 else { return }
                    withAnimation(.snappy) { toast = "Added \(added.formatted()) card\(added == 1 ? "" : "s"). To undo, use Remove all in History." }
                    Task { try? await Task.sleep(for: .seconds(4)); withAnimation(.easeOut) { toast = nil } }
                }
            }
            .overlay(alignment: .bottom) {
                if let toast {
                    Text(toast)
                        .font(.subheadline.weight(.semibold))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .padding(.horizontal, 20).padding(.bottom, 12)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                        .accessibilityAddTraits(.isStaticText)
                }
            }
        }
    }

    // MARK: Layouts

    private var list: some View {
        let shown = visible
        return List {
            Section {
                topBlock(shown)
                    .listRowInsets(EdgeInsets(top: 4, leading: 20, bottom: 12, trailing: 20))
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }
            Section {
                ForEach(shown) { h in
                    NavigationLink(value: h) { HoldingRow(holding: h) }
                        .swipeActions(edge: .trailing) {
                            Button(role: .destructive) { withAnimation { Portfolio.remove(h, context: context) } } label: { Label("Delete", systemImage: "trash") }
                            Button { editing = h } label: { Label("Edit", systemImage: "pencil") }.tint(.indigo)
                        }
                        .contextMenu { menu(h) }
                }
                if shown.isEmpty { noMatches.listRowSeparator(.hidden) }
            } header: {
                filterBar.textCase(nil).padding(.bottom, 6)
            }
        }
        .listStyle(.plain)
        .animation(.snappy, value: filter)
        .animation(.snappy, value: sort)
    }

    private var grid: some View {
        let shown = visible
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                topBlock(shown)
                filterBar
                if shown.isEmpty { noMatches }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 12)], spacing: 18) {
                    ForEach(shown) { h in
                        NavigationLink(value: h) { HoldingTile(holding: h) }
                            .buttonStyle(.plain)
                            .contextMenu { menu(h) }
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
            .animation(.snappy, value: filter)
            .animation(.snappy, value: sort)
        }
    }

    @ViewBuilder private func menu(_ h: Holding) -> some View {
        Button { editing = h } label: { Label("Edit", systemImage: "pencil") }
        Menu {
            ForEach(watch.allBinders) { b in
                Button { move([h], to: b) } label: {
                    if watch.binder(of: h) == b.id { Label(b.name, systemImage: "checkmark") } else { Text(b.name) }
                }
            }
        } label: { Label("Move to…", systemImage: "folder") }
        Button(role: .destructive) { withAnimation { Portfolio.remove(h, context: context) } } label: { Label("Delete", systemImage: "trash") }
    }

    private var deleteTitle: String {
        guard let b = deleting else { return "" }
        let n = holdings.filter { watch.binder(of: $0) == b.id }.count
        return "Delete \"\(b.name)\"? Its \(n) card\(n == 1 ? "" : "s") move to Main."
    }

    private func flash(_ text: String) {
        withAnimation(.snappy) { toast = text }
        Task { try? await Task.sleep(for: .seconds(3)); withAnimation(.easeOut) { toast = nil } }
    }

    /// Moving never touches prices or quantities, only the binder (and `updatedAt`, so it syncs).
    private func move(_ cards: [Holding], to b: Binder) {
        for h in cards { h.binderID = b.isMain ? nil : b.id; h.touch() }
        try? context.save()
        CollectionSync.shared.syncSoon(context)
        flash("Moved \(cards.count) card\(cards.count == 1 ? "" : "s") to \(b.name).")
    }

    private func delete(_ b: Binder) {
        let inside = holdings.filter { watch.binder(of: $0) == b.id }
        for h in inside { h.binderID = nil; h.touch() }
        try? context.save()
        watch.removeBinder(b.id)
        binderRaw = "all"
        CollectionSync.shared.syncSoon(context)
        flash("Deleted \(b.name). \(inside.count) card\(inside.count == 1 ? "" : "s") moved to Main.")
    }

    /// Filter, sort and list/grid in one row above the cards, as on the website.
    private var filterBar: some View {
        HStack(spacing: 10) {
            Picker("Filter", selection: $filter) { ForEach(Filter.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                .pickerStyle(.segmented)
            Menu {
                Picker("Sort", selection: $sort) { ForEach(Sort.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
            } label: {
                Image(systemName: "arrow.up.arrow.down").frame(width: 34, height: 30)
                    .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
            .accessibilityLabel("Sort")
            Button {
                withAnimation(.snappy) { layoutRaw = layout == .list ? Layout.grid.rawValue : Layout.list.rawValue }
            } label: {
                Image(systemName: layout == .list ? "square.grid.2x2" : "list.bullet")
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: 34, height: 30)
                    .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
            .accessibilityLabel(layout == .list ? "Show as a grid" : "Show as a list")
        }
        .font(.subheadline.weight(.semibold))
        .buttonStyle(.plain)
        .foregroundStyle(.primary)
    }

    private var noMatches: some View {
        ContentUnavailableView.search(text: query)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 24)
    }

    /// The value header, or a one-line summary of what the search found.
    @ViewBuilder private func topBlock(_ shown: [Holding]) -> some View {
        if searching {
            let value = shown.reduce(0) { $0 + ($1.totalValue ?? 0) }
            let count = shown.reduce(0) { $0 + $1.quantity }
            HStack(alignment: .firstTextBaseline) {
                Text("\(count) card\(count == 1 ? "" : "s") found").font(.subheadline.weight(.semibold))
                Spacer()
                Text(Fmt.money(value)).font(.title3.weight(.bold)).monospacedDigit().contentTransition(.numericText(value: value))
            }
            .animation(.snappy, value: value)
        } else {
            BinderChips(binders: watch.allBinders, selected: binder?.id,
                        pick: { binderRaw = $0?.uuidString ?? "all" },
                        add: { binderSheet = .new },
                        rename: { binderSheet = .rename($0) },
                        remove: { deleting = $0 })
            CollectionHeader(holdings: scoped, snapshots: binder == nil ? snapshots : [], binderName: binder?.name) { fillingPaid = true }
        }
    }

    private func refresh() async {
        guard !refreshing else { return }
        refreshing = true
        defer { refreshing = false }
        await Portfolio.refreshPrices(context: context)
    }
}

/// The value, the chart and the counts. Its own view, so dragging along the chart only
/// redraws this and not the whole card list under it.
private struct CollectionHeader: View {
    let holdings: [Holding]
    let snapshots: [ValueSnapshot]
    /// Set when a binder is selected: the label and chart note change (there's no past history per binder).
    var binderName: String? = nil
    /// Opens "What you paid".
    var onAddPaid: () -> Void = {}
    @State private var range: Span = .threeMonths
    @State private var selected: Date?
    /// The big value grows with the text size setting instead of staying at 42 pt.
    @ScaledMetric(relativeTo: .largeTitle) private var valueSize: CGFloat = 42
    @Environment(\.dynamicTypeSize) private var typeSize

    enum Span: String, CaseIterable {
        case month = "1M", threeMonths = "3M", sixMonths = "6M", year = "1Y"
        /// For VoiceOver: "3M" is read as "3 meters".
        var spoken: String {
            switch self {
            case .month: return "last month"
            case .threeMonths: return "last 3 months"
            case .sixMonths: return "last 6 months"
            case .year: return "last year"
            }
        }

        var days: Int {
            switch self {
            case .month: return 30
            case .threeMonths: return 90
            case .sixMonths: return 180
            case .year: return 365
            }
        }
    }

    struct Point { let date: Date; let value: Double }

    struct Totals {
        var value = 0.0, cost = 0.0, costedValue = 0.0, week = 0.0
        var cards = 0, graded = 0
        /// Copies with both a price paid and a value: the ones profit covers (docs/design/profit.md).
        var covered = 0
        /// Played copies valued at Near Mint because their condition has no price yet.
        var nearMintPlayed = 0

        init(_ holdings: [Holding]) {
            for h in holdings {
                let v = h.totalValue
                value += v ?? 0
                cards += h.quantity
                if h.isGraded { graded += h.quantity }
                if NearMintFallback.applies(h) { nearMintPlayed += h.quantity }
                // Profit only counts copies with a price paid and a value. A missing price paid is never filled in.
                if let c = h.totalCost, let v { cost += c; costedValue += v; covered += h.quantity }
                if let v, let c = h.change7d { week += v - v / (1 + c) }
            }
        }
    }

    var body: some View {
        let t = Totals(holdings)
        let cutoff = Calendar.current.date(byAdding: .day, value: -range.days, to: .now) ?? .distantPast
        let series = snapshots.map { Point(date: $0.date, value: $0.value) }.filter { $0.date >= cutoff }
        let shown = selected.flatMap { d in series.min(by: { abs($0.date.timeIntervalSince(d)) < abs($1.date.timeIntervalSince(d)) }) }
        VStack(alignment: .leading, spacing: 6) {
            Text(shown.map { $0.date.formatted(date: .abbreviated, time: .omitted) } ?? (binderName.map { "\($0) value" } ?? "Collection value"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Text(Fmt.money(shown?.value ?? t.value))
                .font(.system(size: valueSize, weight: .bold, design: .rounded))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .contentTransition(.numericText(value: shown?.value ?? t.value))
                .animation(.snappy, value: shown?.value ?? t.value)
            AdaptiveStack(spacing: 8) {
                if t.week != 0 {
                    HStack(spacing: 8) {
                        Text(Fmt.signedMoney(t.week))
                            .font(.footnote.weight(.semibold).monospacedDigit())
                            .lineLimit(1).minimumScaleFactor(0.6)
                            .foregroundStyle(t.week >= 0 ? Color.up : Color.down)
                        Text("this week").font(.footnote).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            profit(t)
            if t.nearMintPlayed > 0 {
                Text(t.nearMintPlayed == 1
                     ? "1 played card is valued at Near Mint. There's no price for its condition yet."
                     : "\(t.nearMintPlayed) played cards are valued at Near Mint. There's no price for their condition yet.")
                    .font(.footnote).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if series.count > 1 {
                chart(series).frame(height: 160).padding(.top, 10)
                Picker("Range", selection: $range) { ForEach(Span.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                    .pickerStyle(.segmented)
                    .padding(.top, 4)
            }
            AdaptiveStack(spacing: 10) {
                StatTile(title: "Cards", value: t.cards.formatted())
                StatTile(title: "Unique", value: holdings.count.formatted())
                StatTile(title: "Graded", value: t.graded.formatted())
            }
            .padding(.top, 10)
        }
    }

    /// "+$2,376 profit (+35%) on $6,735 paid", then "Based on 18 of 28 cards. Add what you paid →".
    @ViewBuilder private func profit(_ t: Totals) -> some View {
        if t.cards > 0 {
            if t.cost > 0 {
                let p = t.costedValue - t.cost
                ViewThatFits(in: .horizontal) {
                    profitLine(p, t.cost)
                    VStack(alignment: .leading, spacing: 2) { profitLine(p, t.cost) }
                }
                .accessibilityElement(children: .combine)
            }
            if t.covered < t.cards {
                Button(action: onAddPaid) {
                    Text(t.cost > 0 ? "Based on \(t.covered.formatted()) of \(t.cards.formatted()) cards. **Add what you paid →**"
                                    : "**Add what you paid to see your profit →**")
                        .font(.footnote).foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(minHeight: 30, alignment: .leading)
                }
                .buttonStyle(.plain)
                .tint(.accentColor)
            }
        }
    }

    @ViewBuilder private func profitLine(_ p: Double, _ paid: Double) -> some View {
        HStack(spacing: 5) {
            Text("\(Fmt.signedMoney(p)) \(p >= 0 ? "profit" : "loss") (\(Fmt.percent(p / paid)))")
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(p >= 0 ? Color.up : Color.down)
                .lineLimit(1)
            Text("on \(Fmt.money(paid)) paid").font(.footnote).foregroundStyle(.secondary).lineLimit(1)
        }
    }

    private func chart(_ series: [Point]) -> some View {
        let up = (series.last?.value ?? 0) >= (series.first?.value ?? 0)
        let tint = up ? Color.up : Color.down
        let lo = series.map(\.value).min() ?? 0
        let hi = series.map(\.value).max() ?? 1
        let pad = max((hi - lo) * 0.15, 1)
        return Chart {
            ForEach(series, id: \.date) { p in
                AreaMark(x: .value("Day", p.date), yStart: .value("Low", lo - pad), yEnd: .value("Value", p.value))
                    .foregroundStyle(LinearGradient(colors: [tint.opacity(0.22), tint.opacity(0.0)], startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Day", p.date), y: .value("Value", p.value))
                    .foregroundStyle(tint)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .interpolationMethod(.monotone)
            }
            if let selected {
                RuleMark(x: .value("Selected", selected)).foregroundStyle(.secondary.opacity(0.5)).lineStyle(StrokeStyle(lineWidth: 1))
            }
        }
        .chartYScale(domain: (lo - pad)...(hi + pad))
        .chartXAxis(.hidden)
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                AxisGridLine().foregroundStyle(.quaternary)
                AxisValueLabel { if let d = v.as(Double.self) { Text(Fmt.money(d)).font(.caption2) } }
            }
        }
        .chartXSelection(value: $selected)
        .sensoryFeedback(.selection, trigger: selected)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Collection value, \(range.spoken)")
        .accessibilityValue("From \(Fmt.money(series.first?.value)) to \(Fmt.money(series.last?.value))")
    }
}

/// A played raw copy valued at the Near Mint price because its own condition has no real
/// price yet (repricing records the price it used in `priceBasis`: "raw" is Near Mint).
enum NearMintFallback {
    static func applies(_ h: Holding) -> Bool {
        !h.isGraded && h.condition.uppercased() != "NM" && h.customValue == nil && !h.isChinese
            && h.unitValue != nil && h.priceBasis == "raw"
    }
}

struct HoldingRow: View {
    let holding: Holding
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // At the accessibility text sizes the value moves under the name, so neither gets cut off.
        let big = typeSize.isAccessibilitySize
        HStack(alignment: big ? .top : .center, spacing: 12) {
            CardImage(url: URL(string: holding.imageURL ?? ""), name: holding.name, game: holding.gameKind)
                .frame(width: 44)
                .chineseBanner(holding.isChinese)
                .accessibilityHidden(true)
            AdaptiveStack(spacing: 8) {
                details
                if !big { Spacer(minLength: 8) }
                price(alignment: big ? .leading : .trailing)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Text(Jumbo.name(holding.name, setName: holding.setName)).font(.body.weight(.semibold)).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                if Jumbo.isJumbo(setName: holding.setName) { JumboLabel() }
                if holding.isChinese { ChineseLabel() }
                if holding.quantity > 1 {
                    Text("×\(holding.quantity)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                }
            }
            Text(holding.subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
            GradeBadge(grader: holding.grader, grade: holding.grade, condition: holding.condition)
        }
    }

    private func price(alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 3) {
            Text(Fmt.money(holding.totalValue))
                .font(.body.weight(.semibold).monospacedDigit())
                .contentTransition(.numericText(value: holding.totalValue ?? 0))
            if let gain = holding.gain {
                Text(Fmt.signedMoney(gain)).font(.caption.weight(.semibold).monospacedDigit()).foregroundStyle(gain >= 0 ? Color.up : Color.down)
                if let paid = holding.totalCost {
                    Text("paid \(Fmt.money(paid))").font(.caption2).foregroundStyle(.secondary).monospacedDigit()
                }
            } else {
                DeltaLabel(value: holding.change7d)
            }
            if NearMintFallback.applies(holding) {
                Text("NM price").font(.caption2).foregroundStyle(.secondary)
                    .accessibilityLabel("Valued at the Near Mint price")
            }
        }
    }
}

/// A card in the collection grid: the art, how many, and what it's worth.
struct HoldingTile: View {
    let holding: Holding

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            CardImage(url: URL(string: holding.imageURL ?? ""), name: holding.name, game: holding.gameKind, corner: 5)
                .accessibilityHidden(true)
                .chineseBanner(holding.isChinese)
                .jumboTag(Jumbo.isJumbo(setName: holding.setName))
                .cardShadow(corner: 5)
                .overlay(alignment: .topTrailing) {
                    if holding.quantity > 1 {
                        Text("×\(holding.quantity)")
                            .font(.caption2.weight(.heavy)).monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6).padding(.vertical, 3)
                            .background(.black.opacity(0.65), in: Capsule())
                            .padding(5)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    if holding.isGraded { GradeBadge(grader: holding.grader, grade: holding.grade).background(.background, in: RoundedRectangle(cornerRadius: 5)).padding(5) }
                }
            Text(Jumbo.name(holding.name, setName: holding.setName)).font(.caption.weight(.semibold)).lineLimit(2)
                .accessibilityLabel(Jumbo.isJumbo(setName: holding.setName) ? "\(Jumbo.name(holding.name, setName: holding.setName)), Jumbo card" : holding.name)
            HStack(spacing: 4) {
                Text(Fmt.money(holding.totalValue)).font(.caption.weight(.bold)).monospacedDigit()
                Spacer(minLength: 2)
                DeltaLabel(value: holding.change7d).font(.caption2)
            }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
