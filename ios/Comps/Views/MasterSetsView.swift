import SwiftUI
import SwiftData

/// Every set with your progress toward the master set.
@MainActor
struct MasterSetsView: View {
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @AppStorage("masterSetMode") private var modeRaw = MSMode.master.rawValue
    @State private var sets: [MSSetInfo] = []
    @State private var loaded = false
    @State private var query = ""
    /// Holds a set and, from a set, a card: both the set page and the card page are pushed here.
    @State private var path = NavigationPath()
    @Environment(\.dismiss) private var dismiss
    /// Opened from Collection: gets a Done button.
    var inSheet = false

    private var mode: MSMode { MSMode(rawValue: modeRaw) ?? .master }

    var body: some View {
        NavigationStack(path: $path) {
            let owned = MasterSet.ownedMap(holdings)
            let rows = filtered.map { ($0, MasterSet.progress($0.slots, owned, mode)) }
            let started = rows.filter { $0.1.owned > 0 }.sorted { $0.1.fraction != $1.1.fraction ? $0.1.fraction > $1.1.fraction : $0.1.value > $1.1.value }
            List {
                Section {
                    Picker("Count", selection: $modeRaw) {
                        ForEach(MSMode.allCases) { Text($0.rawValue).tag($0.rawValue) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                } footer: {
                    Text("Every card in every printing: normal, reverse holo, Poké Ball, Master Ball, Energy Symbol and more. Prices are raw market prices.")
                }

                if !loaded {
                    Section { HStack { Spacer(); ProgressView(); Spacer() } }
                } else if sets.isEmpty {
                    Section { Text("Connect your price site in Settings to load the card list.").foregroundStyle(.secondary) }
                } else {
                    Section("Your sets") {
                        if started.isEmpty {
                            Label("Open a set and tap cards to mark the printings you have. Cards you scan or add show up here too.", systemImage: "checklist")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                        ForEach(started, id: \.0.id) { row in
                            NavigationLink(value: row.0) { MasterSetRow(set: row.0, progress: row.1, mode: mode, started: true) }
                        }
                    }
                    ForEach(seriesGroups(rows), id: \.0) { group in
                        Section(group.0) {
                            ForEach(group.1, id: \.0.id) { row in
                                NavigationLink(value: row.0) { MasterSetRow(set: row.0, progress: row.1, mode: mode, started: false) }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Sets")
            .toolbar { if inSheet { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } } }
            .searchable(text: $query, prompt: "Find a set")
            .navigationDestination(for: MSSetInfo.self) { set in
                MasterSetDetailView(set: set, openCard: { path.append(MSCardRoute(cardID: $0)) })
            }
            // Every card opens the same card page (docs/design/navigation.md). Sets reached its
            // cards only through the printings sheet, which is the one place in the app a card
            // didn't.
            .navigationDestination(for: MSCardRoute.self) { CardDetailView(cardID: $0.cardID) }
            .task { await load() }
            .refreshable { await load(force: true) }
        }
    }

    private var filtered: [MSSetInfo] {
        let words = query.lowercased().split(separator: " ").map(String.init)
        guard !words.isEmpty else { return sets }
        return sets.filter { s in
            let hay = "\(s.name) \(s.code ?? "") \(s.series)".lowercased()
            return words.allSatisfy { hay.contains($0) }
        }
    }

    private func seriesGroups(_ rows: [(MSSetInfo, MSProgress)]) -> [(String, [(MSSetInfo, MSProgress)])] {
        var order: [String] = []
        var groups: [String: [(MSSetInfo, MSProgress)]] = [:]
        for r in rows {
            if groups[r.0.series] == nil { order.append(r.0.series) }
            groups[r.0.series, default: []].append(r)
        }
        return order.map { ($0, groups[$0] ?? []) }
    }

    private func load(force: Bool = false) async {
        await Catalog.shared.ensureLoaded(force: force)
        sets = await Catalog.shared.masterSets()
        loaded = true
        if let id = Screenshots.value("-set"), path.isEmpty, let s = sets.first(where: { $0.id == id }) { path.append(s) }
    }
}

/// A card opened from a set. Its own type rather than a bare String, so the stack can't confuse it
/// with any other string someone pushes later.
struct MSCardRoute: Hashable {
    let cardID: String
}

struct MasterSetRow: View {
    let set: MSSetInfo
    let progress: MSProgress
    let mode: MSMode
    let started: Bool

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: set.art, name: set.name, game: .pokemon, corner: 3)
                .frame(width: 38)
                .cardShadow(corner: 3)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(set.name).font(.subheadline.weight(.semibold)).lineLimit(2)
                    if Jumbo.isJumbo(setName: set.name) { JumboLabel() }
                }
                if started {
                    Text("\(progress.owned) of \(progress.total) owned" + (progress.isComplete ? " · Complete" : " · \(Fmt.money(progress.toComplete)) to go"))
                        .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                } else {
                    Text([set.released.map { String($0.prefix(4)) }, "\(progress.total) \(mode == .master ? "printings" : "cards")",
                          progress.owned > 0 ? "\(progress.percentText) done" : nil].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(.secondary).monospacedDigit()
                }
            }
            Spacer(minLength: 8)
            if started {
                ZStack {
                    ProgressRing(value: progress.fraction, lineWidth: 4)
                    Text(progress.percentText).font(.system(size: 10, weight: .bold)).monospacedDigit()
                }
                .frame(width: 42, height: 42)
            } else {
                Text(Fmt.money(progress.full)).font(.subheadline.weight(.semibold)).monospacedDigit()
            }
        }
        .padding(.vertical, 2)
    }
}

/// One set: what you have, what it's worth, what's left, card by card. Search finds a card in the set.
@MainActor
struct MasterSetDetailView: View {
    let set: MSSetInfo
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @AppStorage("masterSetMode") private var modeRaw = MSMode.master.rawValue
    @State private var filter: Filter = .all
    @State private var sortBy: SlotSort = .number
    @State private var query = ""
    @State private var selected: MSSlot?
    /// A card the printings sheet asked for, opened once the sheet has closed.
    @State private var pendingCard: String?
    /// The narrowing controls, open.
    @State private var filtering = Screenshots.flag("-filters")
    /// Pushes a card page onto the Sets stack (MasterSetsView owns it).
    var openCard: (String) -> Void = { _ in }

    enum Filter: String, CaseIterable { case all = "All", missing = "Missing", have = "Have" }
    enum SlotSort { case number, toBuy, price }
    private var mode: MSMode { MSMode(rawValue: modeRaw) ?? .master }
    private var unit: String { mode == .master ? "printings" : "cards" }

    var body: some View {
        let owned = MasterSet.ownedMap(holdings)
        let p = MasterSet.progress(set.slots, owned, mode)
        let shown = visible(owned)
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                hero(p)

                VStack(spacing: 10) {
                    StatTile(title: "Set value", value: p.priced == 0 ? "No prices yet" : Fmt.money(p.full),
                             note: p.unpriced > 0 ? "\(p.priced) of \(p.total) \(unit) priced" : "Near Mint prices")
                        .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 10) {
                        StatTile(title: "You own", value: Fmt.money(p.value), note: "\(p.owned) of \(p.total) \(unit)")
                        StatTile(title: "Missing", value: p.isComplete ? "Complete" : Fmt.money(p.toComplete),
                                 note: p.isComplete ? nil : "\(p.total - p.owned) \(unit) to go", tint: p.isComplete ? .up : .primary)
                    }
                }
                if p.unpriced > 0 {
                    Text("\(p.unpriced) printing\(p.unpriced == 1 ? " has" : "s have") no price yet. They're not in these totals.")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Text(mode == .master ? "Near Mint prices. Your own copies aren't priced here: see Collection for what they're worth."
                                     : "Cheapest printing of each card. Near Mint prices. Your own copies aren't priced here: see Collection for what they're worth.")
                    .font(.caption).foregroundStyle(.secondary)

                // One row where there were two. Master set or Cards changes what the list *is* — every
                // printing, or one line per card — so it stays out here; All / Missing / Have only
                // narrows it, so it is behind Filters; the order is a menu, as it already was
                // (docs/design/navigation.md).
                HStack(spacing: 10) {
                    Picker("Count", selection: $modeRaw) { ForEach(MSMode.allCases) { Text($0.rawValue).tag($0.rawValue) } }
                        .pickerStyle(.segmented)
                    Menu {
                        Picker("Sort", selection: $sortBy) {
                            Label("Card number", systemImage: "number").tag(SlotSort.number)
                            Label("Most to buy", systemImage: "dollarsign").tag(SlotSort.toBuy)
                            Label("Price: high to low", systemImage: "arrow.down").tag(SlotSort.price)
                        }
                    } label: {
                        Image(systemName: "arrow.up.arrow.down")
                            .font(.subheadline.weight(.semibold))
                            .frame(width: 34, height: 34)
                            .background(Color(.tertiarySystemFill), in: Circle())
                    }
                    .accessibilityLabel("Sort")
                    FiltersButton(count: filter == .all ? 0 : 1) { filtering = true }
                }

                if shown.isEmpty {
                    ContentUnavailableView {
                        Label(query.isEmpty ? (filter == .missing ? "Nothing missing" : "Nothing here yet") : "No cards match", systemImage: query.isEmpty ? "checkmark.seal" : "magnifyingglass")
                    } description: {
                        Text(!query.isEmpty ? "Try the card’s name or number." : filter == .missing ? "You have every card in this set." : "Tap a card to mark the printings you have.")
                    }
                    .padding(.top, 20)
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 12)], spacing: 18) {
                    ForEach(shown) { s in
                        Button { selected = s } label: { SlotTile(slot: s, owned: owned, mode: mode, jumbo: Jumbo.isJumbo(setName: set.name)) }
                            .buttonStyle(.plain)
                            .pressable()
                    }
                }
                .animation(.snappy, value: shown.map(\.id))
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(set.name)
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Find a card in this set")
        // The card page is pushed once the sheet has gone, not alongside it: a push started while a
        // sheet is dismissing gets dropped, and you tap a card and arrive nowhere.
        .sheet(item: $selected, onDismiss: {
            if let id = pendingCard { pendingCard = nil; openCard(id) }
        }) { s in
            SlotSheet(slot: s, setName: set.name, onOpenCard: { pendingCard = $0; selected = nil })
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $filtering) {
            FiltersSheet(changed: filter != .all, reset: { filter = .all }) {
                Section {
                    Picker("Show", selection: $filter) {
                        ForEach(Filter.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                } footer: {
                    Text("Missing is what you'd still have to buy. Have is what you've marked off.")
                }
            }
        }
    }

    /// Set art, name and a ring that fills as you collect.
    private func hero(_ p: MSProgress) -> some View {
        HStack(spacing: 16) {
            ZStack {
                ProgressRing(value: p.fraction, lineWidth: 8)
                VStack(spacing: 0) {
                    Text(p.percentText).font(.title3.weight(.bold)).monospacedDigit()
                    Text(p.isComplete ? "complete" : "done").font(.caption2).foregroundStyle(.secondary)
                }
            }
            .frame(width: 86, height: 86)
            VStack(alignment: .leading, spacing: 4) {
                Text(set.name).font(.title3.weight(.bold)).lineLimit(2)
                Text([set.series, set.released.map { String($0.prefix(4)) }].compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline).foregroundStyle(.secondary)
                Text("\(p.owned) of \(p.total) \(mode == .master ? "printings" : "cards")")
                    .font(.subheadline.weight(.semibold)).monospacedDigit()
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            ZStack(alignment: .trailing) {
                Color(.secondarySystemGroupedBackground)
                CardImage(url: set.art, name: set.name, game: .pokemon, corner: 8)
                    .frame(width: 150)
                    .rotationEffect(.degrees(8))
                    .offset(x: 40, y: 10)
                    .opacity(0.22)
                    .blur(radius: 1.5)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .shadow(color: .black.opacity(0.06), radius: 10, y: 3)
        .padding(.top, 4)
    }

    private func visible(_ owned: [String: Int]) -> [MSSlot] {
        var xs = set.slots
        switch filter {
        case .all: break
        case .missing: xs = xs.filter { !MasterSet.isDone($0, owned, mode) }
        case .have: xs = xs.filter { s in s.printings.contains { MasterSet.have($0, owned) > 0 } }
        }
        let words = query.lowercased().split(separator: " ").map(String.init)
        if !words.isEmpty {
            xs = xs.filter { s in
                let number = s.number.lowercased()
                let hay = ([s.name, s.rarity ?? "", number, "#\(number)", String(number.drop { $0 == "0" })] + s.printings.map(\.label)).joined(separator: " ").lowercased()
                return words.allSatisfy { hay.contains($0) }
            }
        }
        switch sortBy {
        case .number: break
        case .toBuy: xs.sort { MasterSet.missingCost($0, owned, mode) > MasterSet.missingCost($1, owned, mode) }
        case .price: xs.sort { (MasterSet.slotPrice($0, owned, mode)?.price ?? -1) > (MasterSet.slotPrice($1, owned, mode)?.price ?? -1) }
        }
        return xs
    }
}

struct SlotTile: View {
    let slot: MSSlot
    let owned: [String: Int]
    let mode: MSMode
    var jumbo = false

    var body: some View {
        let any = slot.printings.contains { MasterSet.have($0, owned) > 0 }
        let done = MasterSet.isDone(slot, owned, mode)
        VStack(alignment: .leading, spacing: 5) {
            CardImage(url: slot.image, name: slot.name, game: .pokemon, corner: 5)
                .saturation(any ? 1 : 0.2)
                .cardShadow(corner: 5)
                .opacity(any ? 1 : 0.45)
                .overlay(alignment: .topTrailing) {
                    if done {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.title3)
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(Color.white, Color.up)
                            .padding(5)
                    }
                }
            HStack(spacing: 4) {
                Text(slot.name).font(.caption.weight(.semibold)).lineLimit(1)
                if jumbo { JumboLabel() }
            }
            HStack {
                Text("#\(slot.number)").foregroundStyle(.secondary)
                Spacer(minLength: 4)
                slotPrice()
            }
            .font(.caption2.weight(.medium)).monospacedDigit()
            FlowChips(printings: slot.printings, owned: owned)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(slot.name), number \(slot.number), \(slot.printings.filter { MasterSet.have($0, owned) > 0 }.count) of \(slot.printings.count) printings")
    }
}

extension SlotTile {
    /// The slot's price, always: owned slots show it with a Have tag, missing ones what they'd cost.
    @ViewBuilder func slotPrice() -> some View {
        if let sp = MasterSet.slotPrice(slot, owned, mode) {
            HStack(spacing: 4) {
                if sp.owned { Text("Have").foregroundStyle(Color.up) }
                Text(Fmt.money(sp.price) + (!sp.owned && sp.printings > 1 ? " · \(sp.printings) printings" : "")).lineLimit(1).minimumScaleFactor(0.7)
            }
        } else {
            Text("No price yet").foregroundStyle(.secondary)
        }
    }
}

/// Small printing badges (N, RH, PB, MB…), filled for the ones you have.
struct FlowChips: View {
    let printings: [MSPrinting]
    let owned: [String: Int]

    var body: some View {
        HStack(spacing: 3) {
            ForEach(printings) { p in
                PrintingChip(text: p.short, have: MasterSet.have(p, owned) > 0)
            }
        }
        .lineLimit(1)
    }
}

struct PrintingChip: View {
    let text: String
    let have: Bool
    var large = false

    var body: some View {
        Text(text)
            .font(.system(size: large ? 12 : 9.5, weight: .semibold))
            .padding(.horizontal, large ? 6 : 4)
            .frame(minWidth: large ? 32 : 20, minHeight: large ? 24 : 16)
            .foregroundStyle(have ? Color.accentColor : Color.secondary)
            .background(have ? Color.accentColor.opacity(0.14) : Color.clear, in: RoundedRectangle(cornerRadius: 5, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 5, style: .continuous).strokeBorder(have ? Color.clear : Color.secondary.opacity(0.35), lineWidth: 1))
    }
}

/// A card's printings: mark the ones you have (adds them to your collection) or take copies away.
@MainActor
struct SlotSheet: View {
    let slot: MSSlot
    let setName: String
    /// Opens this card's page. The sheet closes first; the set page does the pushing.
    var onOpenCard: (String) -> Void = { _ in }
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @State private var confirmGraded: Holding?

    var body: some View {
        let owned = MasterSet.ownedMap(holdings)
        NavigationStack {
            List {
                Section {
                    // The card itself opens the card page, the same one every other screen opens
                    // (docs/design/navigation.md). This sheet is for marking printings; prices,
                    // history and grading live there.
                    Button { onOpenCard(slot.cardID) } label: {
                        HStack(alignment: .top, spacing: 14) {
                            CardImage(url: slot.imageLarge ?? slot.image, name: slot.name, game: .pokemon, corner: 6)
                                .frame(width: 92)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(slot.name).font(.headline).foregroundStyle(.primary)
                                    .multilineTextAlignment(.leading)
                                Text(["#\(slot.number)", slot.rarity].compactMap { $0 }.joined(separator: " · "))
                                    .font(.subheadline).foregroundStyle(.secondary)
                                let have = slot.printings.filter { MasterSet.have($0, owned) > 0 }.count
                                Text("\(have) of \(slot.printings.count) printings").font(.subheadline).foregroundStyle(.secondary)
                                Text("Prices and history")
                                    .font(.subheadline.weight(.semibold)).foregroundStyle(.tint)
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right")
                                .font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                                .padding(.top, 4)
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(slot.name), number \(slot.number). Open its card page.")
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                }
                Section {
                    ForEach(slot.printings) { p in
                        let n = MasterSet.have(p, owned)
                        HStack(spacing: 12) {
                            PrintingChip(text: p.short, have: n > 0, large: true)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.label).font(.body.weight(.semibold))
                                Text(p.price.map { "\(Fmt.money($0)) · Near Mint" } ?? "No price yet").font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                            }
                            Spacer()
                            if n > 0 {
                                HStack(spacing: 10) {
                                    Button { remove(p) } label: { Image(systemName: "minus.circle.fill").font(.title2) }
                                        .accessibilityLabel("Remove one \(p.label)")
                                    Text("\(n)").font(.body.weight(.semibold)).monospacedDigit().frame(minWidth: 18)
                                    Button { add(p) } label: { Image(systemName: "plus.circle.fill").font(.title2) }
                                        .accessibilityLabel("Add one \(p.label)")
                                }
                                .buttonStyle(.borderless)
                                .symbolRenderingMode(.hierarchical)
                            } else {
                                Button { add(p) } label: { Label("Have it", systemImage: "plus") }
                                    .buttonStyle(.borderedProminent)
                                    .buttonBorderShape(.capsule)
                                    .controlSize(.small)
                            }
                        }
                    }
                } footer: {
                    Text("Prices are Near Mint. If you own a played copy, Collection prices it by its condition when we have that price. Marking a printing adds a Near Mint copy; edit it there for condition, grade or cost.")
                }
            }
            .navigationTitle("#\(slot.number)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("Remove a graded copy?", isPresented: Binding(get: { confirmGraded != nil }, set: { if !$0 { confirmGraded = nil } }), titleVisibility: .visible) {
                Button("Remove", role: .destructive) {
                    if let h = confirmGraded { take(h) }
                    confirmGraded = nil
                }
            } message: {
                if let h = confirmGraded { Text("Your \(h.grader ?? "") \(h.grade ?? "") copy leaves your collection.") }
            }
        }
    }

    private func add(_ p: MSPrinting) {
        let h = Holding(cardID: p.cardID, game: "pokemon", name: p.productName, setName: setName, number: slot.number,
                        imageURL: p.image, variant: p.variant, condition: "NM", quantity: 1, unitValue: p.price)
        h.rawPrice = p.price
        h.priceBasis = "raw"
        h.priceUpdatedAt = .now
        context.insert(h)
        saved()
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    /// Takes one copy away: raw copies first (newest first); a graded copy only after asking.
    private func remove(_ p: MSPrinting) {
        let copies = holdings.filter { h in
            h.cardID == p.cardID && (h.variant == p.variant || (h.variant == nil && p.isRegular))
        }
        .sorted { a, b in a.isGraded != b.isGraded ? !a.isGraded : a.createdAt > b.createdAt }
        guard let h = copies.first else { return }
        if h.isGraded { confirmGraded = h } else { take(h) }
    }

    private func take(_ h: Holding) {
        if h.quantity > 1 {
            h.quantity -= 1
            h.touch()
            saved()
        } else {
            Portfolio.remove(h, context: context)
        }
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func saved() {
        try? context.save()
        Portfolio.snapshot(context: context)
        CollectionSync.shared.syncSoon(context)
    }
}
