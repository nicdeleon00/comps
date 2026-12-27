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
    @State private var sharing = Screenshots.flag("-shareSheet")
    @State private var together = false
    @State private var exported: SharedFile?
    @State private var exportFailed = false
    @State private var extra: Extra?
    private enum Extra: String, Identifiable { case sales, gifts, wishlists; var id: String { rawValue } }
    @State private var fillingPaid = false
    @State private var picking = false
    @State private var importing: ImportFile?
    /// One toast for this screen: "Added 398 cards…" or "Saved what you paid for 6 cards."
    @State private var toast: String?
    /// "all" or a binder id, remembered (docs/design/binders.md).
    @AppStorage("collection.binder") private var binderRaw = "all"
    @State private var binderSheet: BinderSheetMode?
    @State private var deleting: Binder?
    /// Select mode: tap rows to pick them, then Move to… (docs/design/binders.md).
    @State private var selecting = false
    @State private var picked: Set<UUID> = []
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
        let list = scoped.filter { (filter == .all || ((filter == .graded) == $0.isGraded && (filter == .graded || !$0.isSealed))) && (words.isEmpty || matches($0, words)) }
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
            .sheet(isPresented: $together) { TogetherView() }
            .searchable(text: $query, prompt: "Search your cards")
            .toolbar {
                ToolbarItemGroup(placement: .topBarLeading) {
                    Button { path.append(HistoryRoute.all) } label: { Image(systemName: "clock.arrow.circlepath") }
                        .accessibilityLabel("History")
                    Menu {
                        if layout == .list { Button { selecting = true; picked = [] } label: { Label("Select cards", systemImage: "checkmark.circle") } }
                        Button { sharing = true } label: { Label("Share your collection", systemImage: "link") }
                        Button { together = true } label: { Label("Together", systemImage: "person.2") }
                        if !holdings.isEmpty {
                            // What's on screen: the binder, filter and search apply.
                            ShareLink(item: SaleList.text(visible)) { Label("Share sale list", systemImage: "list.bullet.rectangle") }
                        }
                        Button { picking = true } label: { Label("Import from file", systemImage: "square.and.arrow.down") }
                        if !holdings.isEmpty {
                            Button {
                                if let url = CSVExport.write(holdings) { exported = SharedFile(url: url) } else { exportFailed = true }
                            } label: { Label("Export as CSV", systemImage: "square.and.arrow.up") }
                        }
                        Divider()
                        Button { extra = .sales } label: { Label("Sales", systemImage: "dollarsign.circle") }
                        Button { extra = .gifts } label: { Label("Gifts", systemImage: "gift") }
                        Button { extra = .wishlists } label: { Label("Wishlists", systemImage: "star") }
                    } label: { Image(systemName: "ellipsis.circle") }
                        .accessibilityLabel("More")
                }
            }
            .topBarButtons(first: true)
            .sheet(item: $extra) { which in
                switch which {
                case .sales: SalesView()
                case .gifts: GiftsView()
                case .wishlists: WishlistsView()
                }
            }
            .task {
                guard Account.shared.isSignedIn, let gifts = try? await CollectorAPI.gifts(),
                      gifts.contains(where: { $0.toUser == Account.shared.userID }) else { return }
                flash("A card is waiting for you: More, then Gifts.")
            }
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
            .safeAreaInset(edge: .bottom) { if selecting { selectBar } }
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
                    if selecting {
                        Button { toggle(h) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: picked.contains(h.id) ? "checkmark.circle.fill" : "circle")
                                    .font(.title3).foregroundStyle(picked.contains(h.id) ? Color.accentColor : .secondary)
                                HoldingRow(holding: h)
                            }
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(picked.contains(h.id) ? .isSelected : [])
                    } else {
                    NavigationLink(value: h) { HoldingRow(holding: h) }
                        .swipeActions(edge: .trailing) {
                            Button(role: .destructive) { withAnimation { Portfolio.remove(h, context: context) } } label: { Label("Delete", systemImage: "trash") }
                            // The app's one accent, not a system hue (docs/design/system.md, Colour).
                            Button { editing = h } label: { Label("Edit", systemImage: "pencil") }.tint(.accentColor)
                        }
                        .contextMenu { menu(h) }
                    }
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

    private func toggle(_ h: Holding) {
        if picked.contains(h.id) { picked.remove(h.id) } else { picked.insert(h.id) }
    }

    private var selectBar: some View {
        HStack(spacing: 12) {
            Text("\(picked.count) selected").font(.subheadline.weight(.semibold)).monospacedDigit()
            Spacer()
            Menu("Move to…") {
                ForEach(watch.allBinders) { b in
                    Button(b.name) {
                        move(holdings.filter { picked.contains($0.id) }, to: b)
                        selecting = false; picked = []
                    }
                }
            }
            .disabled(picked.isEmpty)
            Button("Cancel") { selecting = false; picked = [] }
        }
        .font(.subheadline.weight(.semibold))
        .padding(.horizontal, 16).padding(.vertical, 12)
        .background(.regularMaterial)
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
