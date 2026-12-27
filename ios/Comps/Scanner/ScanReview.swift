import SwiftUI
import SwiftData

/// Review everything from a continuous scanning session before it hits the collection.
@MainActor
struct ScanReviewView: View {
    let model: ScannerModel
    var onDone: (Int) -> Void
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var confirmClear = false
    /// Who else has each scanned card, asked once for the whole stack.
    @State private var others: [String: [StackOwner]] = [:]
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]

    private var scannedIDs: [String] { Set(model.items.compactMap { $0.choice?.card.id }).sorted() }

    /// "You have 2 · Sam has 1", or nil when nobody does.
    private func haveLine(_ item: ScanItem, mine: [String: Int]) -> String? {
        guard let id = item.choice?.card.id else { return nil }
        var parts: [String] = []
        if let n = mine[id] { parts.append("You have \(n)") }
        parts += (others[id] ?? []).prefix(2).map { "\($0.shown) has \($0.quantity)" }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private var addable: [ScanItem] { model.items.filter { $0.choice != nil } }

    var body: some View {
        let mine = Dictionary(holdings.map { ($0.cardID, $0.quantity) }, uniquingKeysWith: +)
        return NavigationStack {
            // One section that never comes or goes: changing the list's shape while a row is being
            // swiped away is what crashed it.
            List {
                Section {
                    ForEach(Array(model.items.enumerated()), id: \.element.id) { i, item in
                        NavigationLink {
                            ScanPager(items: model.items, start: i)
                        } label: {
                            ReviewRow(item: item, have: haveLine(item, mine: mine))
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            Button(role: .destructive) { model.remove(item) } label: { Label("Remove", systemImage: "trash") }
                        }
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            // The app's accent: green means money went up, nothing else
                            // (docs/design/system.md, Colour).
                            Button { item.quantity = min(99, item.quantity + 1) } label: { Label("One more", systemImage: "plus") }
                                .tint(.accentColor)
                        }
                        .contextMenu {
                            Button { item.quantity = min(99, item.quantity + 1) } label: { Label("One more copy", systemImage: "plus") }
                            if item.quantity > 1 {
                                Button { item.quantity -= 1 } label: { Label("One fewer copy", systemImage: "minus") }
                            }
                            if let c = item.choice, c.variants.count > 1 {
                                Picker("Printing", selection: Binding(get: { item.variant ?? Catalog.defaultPrinting(c) ?? "" }, set: { item.variant = $0 })) {
                                    ForEach(c.variants, id: \.variant) { v in Text(Printing.name(v)).tag(v.variant) }
                                }
                                .pickerStyle(.menu)
                            }
                            Button(role: .destructive) { model.remove(item, animated: true) } label: { Label("Remove", systemImage: "trash") }
                        }
                    }
                } header: {
                    Label(hint, systemImage: model.items.contains(where: { $0.status == .review }) ? "questionmark.circle.fill" : "hand.draw")
                        .font(.footnote)
                        .textCase(nil)
                }
            }
            .task(id: scannedIDs) {
                // Offline or signed out, the line just shows your own copies.
                guard Account.shared.isSignedIn, !scannedIDs.isEmpty else { return }
                try? await Task.sleep(for: .milliseconds(600)) // several matches often land together
                guard !Task.isCancelled, let rows = try? await TradeAPI.whoOwns(many: scannedIDs) else { return }
                others = Dictionary(grouping: rows, by: \.cardId)
            }
            .navigationTitle("\(model.items.count) scanned")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Keep scanning") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button(role: .destructive) { confirmClear = true } label: { Label("Remove all", systemImage: "trash") }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                    .disabled(model.items.isEmpty)
                    .accessibilityLabel("More")
                }
            }
            .confirmationDialog("Remove all \(model.items.count) scanned cards?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Remove all", role: .destructive) { model.removeAll() }
            } message: {
                Text("They won’t be added to your collection.")
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    let n = model.commit(addable, context: context)
                    onDone(n)
                } label: {
                    HStack {
                        Text("Add \(addable.reduce(0) { $0 + $1.quantity }) to Collection")
                        Spacer()
                        Text(Fmt.money(model.total)).monospacedDigit()
                    }
                    .font(.headline)
                    .padding(.horizontal, 20)
                    .frame(maxWidth: .infinity, minHeight: 52)
                }
                .buttonStyle(.borderedProminent)
                .buttonBorderShape(.roundedRectangle(radius: 14))
                .disabled(addable.isEmpty)
                .padding(.horizontal, 16)
                .padding(.bottom, 8)
                .background(.bar)
            }
        }
    }

    private var hint: String {
        model.items.contains(where: { $0.status == .review })
            ? "Cards marked ? had a close second match. Tap one to check it. Swipe left to remove a card."
            : "Tap a card to fix it. Swipe left to remove it. Saved as you go, so nothing’s lost if the app closes."
    }
}

/// The picture the camera actually took, as it appears beside every scanned row.
struct ScanThumb: View {
    let photo: UIImage
    init(_ photo: UIImage) { self.photo = photo }

    var body: some View {
        Image(uiImage: photo)
            .resizable().aspectRatio(contentMode: .fill)
            .frame(width: 38, height: 53)
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
    }
}

private struct ReviewRow: View {
    let item: ScanItem
    var have: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            ScanThumb(item.photo)
            if let c = item.choice {
                CardImage(url: c.card.imageURL, name: c.card.name, game: c.card.gameKind).frame(width: 38).chineseBanner(item.isChinese)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(c.card.name).font(.body.weight(.semibold)).lineLimit(1)
                        if item.status == .review {
                            Image(systemName: "questionmark.circle.fill").foregroundStyle(.orange)
                        }
                    }
                    Text([item.pocket, c.card.subtitle, Printing.shown(item, c)].compactMap { $0 }.joined(separator: " · ")).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                    GradeBadge(grader: item.grader, grade: item.grade, condition: item.condition)
                    if let have { Text(have).font(.footnote.weight(.medium)).foregroundStyle(.tint) }
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(Fmt.money(item.unitValue)).font(.body.weight(.semibold).monospacedDigit())
                    if item.quantity > 1 { Text("× \(item.quantity)").font(.caption).foregroundStyle(.secondary) }
                }
            } else if item.status == .matching {
                ProgressView()
                Text("Matching…").foregroundStyle(.secondary)
                Spacer()
            } else {
                VStack(alignment: .leading) {
                    Text("No match").font(.body.weight(.semibold))
                    Text("Tap to search by name").font(.footnote).foregroundStyle(.secondary)
                }
                Spacer()
            }
        }
    }
}

/// Swipe through scanned cards, fixing each one.
@MainActor
struct ScanPager: View {
    let items: [ScanItem]
    @State private var index: Int

    init(items: [ScanItem], start: Int) {
        self.items = items
        _index = State(initialValue: min(max(0, start), max(0, items.count - 1)))
    }

    var body: some View {
        TabView(selection: $index) {
            ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
                ScanItemEditor(item: item, embedded: true).tag(i)
            }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .background(Color(.systemGroupedBackground))
        .navigationTitle(items.isEmpty ? "" : "\(index + 1) of \(items.count)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { withAnimation(.snappy) { index = max(0, index - 1) } } label: { Image(systemName: "chevron.left") }
                    .disabled(index == 0)
                    .accessibilityLabel("Previous card")
                Button { withAnimation(.snappy) { index = min(items.count - 1, index + 1) } } label: { Image(systemName: "chevron.right") }
                    .disabled(index >= items.count - 1)
                    .accessibilityLabel("Next card")
            }
        }
        .sensoryFeedback(.selection, trigger: index)
    }
}

/// Fix a scan: choose the right card/printing, grade, condition and quantity.
/// The scan and the current match stay pinned at the top while the list scrolls.
@MainActor
struct ScanItemEditor: View {
    @Bindable var item: ScanItem
    var embedded = false
    @State private var query = ""
    @State private var setFilter: SetOption?
    @State private var results: [ScanCandidate]?
    @State private var searching = false
    @State private var pickingSet = false
    @State private var quickSets: [SetOption] = []
    @State private var searchTask: Task<Void, Never>?
    /// The matched card in the other size (regular ↔ Jumbo), when there is one.
    @State private var otherSize: ScanCandidate?
    @FocusState private var typing: Bool

    private var shown: [ScanCandidate] { results ?? item.candidates }
    private var nearMintOnly: Bool {
        guard item.grader == nil, !item.isChinese, let c = item.choice else { return false }
        return (c.variants.first { $0.variant == item.variant } ?? c.variants.first)?.nearMintOnly(for: item.condition) ?? false
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            List {
                Section {
                    if shown.isEmpty && !searching {
                        Text(results == nil ? "No match yet — search by name or number above." : "No cards found.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(shown) { c in
                        Button { pick(c) } label: { CandidateRow(candidate: c, selected: c.id == item.choice?.id) }
                            .tint(.primary)
                    }
                } header: {
                    Text(listTitle)
                }

                Section {
                    Toggle("Chinese card", isOn: Binding(get: { item.isChinese }, set: { item.language = $0 ? "zh" : nil }))
                } footer: {
                    Text(item.isChinese
                         ? "Added with a CHINESE banner and no market price (set Your value later in the card's editor)."
                         : "Turn on for a Chinese card: it's matched to the same card, marked Chinese, with no market price.")
                }

                Section("Condition") {
                    Toggle("Graded", isOn: Binding(get: { item.grader != nil }, set: { on in
                        item.grader = on ? (item.grader ?? "PSA") : nil
                        item.grade = on ? (item.grade ?? "10") : nil
                    }))
                    if item.grader != nil {
                        Picker("Grader", selection: Binding(get: { item.grader ?? "PSA" }, set: { item.grader = $0 })) {
                            ForEach(Grader.allCases) { Text($0.rawValue).tag($0.rawValue) }
                        }
                        Picker("Grade", selection: Binding(get: { item.grade ?? "10" }, set: { item.grade = $0 })) {
                            ForEach(gradeOptions, id: \.self) { Text($0).tag($0) }
                        }
                    } else {
                        Picker("Condition", selection: $item.condition) {
                            ForEach(CardCondition.allCases) { Text($0.rawValue).tag($0.rawValue) }
                        }
                        .pickerStyle(.segmented)
                    }
                }

                Section {
                    HStack {
                        Text("Value")
                        Spacer()
                        Text(Fmt.money(item.unitValue.map { $0 * Double(item.quantity) })).monospacedDigit().foregroundStyle(.secondary)
                    }
                } footer: {
                    if nearMintOnly { Text("No \(item.condition) price for this card yet, so this is the Near Mint price.") }
                }
            }
            .listStyle(.insetGrouped)
            .scrollDismissesKeyboard(.immediately)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(embedded ? "" : (item.choice?.card.name ?? "Fix match"))
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $pickingSet) { SetPickerView(selection: $setFilter) }
        .onChange(of: query) { runSearch() }
        .onChange(of: setFilter) { runSearch() }
        .task { await loadQuickSets() }
        .task(id: item.choice?.id) { await loadOtherSize() }
    }

    /// "Regular | Jumbo" (docs/design/jumbo.md, "Scanner"): starts on what the scanner matched;
    /// switching swaps the card and price at once and counts as picking a different match.
    /// Not shown when the card has no other size.
    private func sizePicker(_ current: ScanCandidate, _ other: ScanCandidate) -> some View {
        let jumbo = Jumbo.isJumbo(setName: current.card.setName)
        return Picker("Size", selection: Binding(get: { jumbo }, set: { want in if want != jumbo { pick(other) } })) {
            Text("Regular").tag(false)
            Text("Jumbo").tag(true)
        }
        .pickerStyle(.segmented)
        .accessibilityLabel("Card size")
    }

    private func loadOtherSize() async {
        guard let c = item.choice else { otherSize = nil; return }
        await Catalog.shared.ensureLoaded()
        guard let o = await Catalog.shared.otherSize(of: c.card.id) else { otherSize = nil; return }
        let variants = await Catalog.shared.variants(id: o.id)
        otherSize = ScanCandidate(card: o, variants: variants, score: c.score, reason: "Other size")
    }

    // MARK: Pinned header

    private var header: some View {
        VStack(spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                compare(title: item.pocket.map { "Your scan · \($0)" } ?? "Your scan") {
                    ScanPhotoView(item: item)
                }
                compare(title: item.choice.map { "\($0.card.subtitle) · \(Fmt.money(item.unitValue))" } ?? "No match") {
                    if let c = item.choice {
                        CardImage(url: c.card.largeImageURL, name: c.card.name, game: c.card.gameKind, corner: 8)
                            .chineseBanner(item.isChinese)
                            .id(c.id)
                            .transition(.opacity)
                    } else {
                        RoundedRectangle(cornerRadius: 8, style: .continuous).fill(.quaternary)
                    }
                }
            }
            .frame(height: typing ? 118 : 196)
            .frame(maxWidth: .infinity)

            if !typing, let c = item.choice {
                QuickFix(item: item, candidate: c)
                    .transition(.opacity)
                if let other = otherSize { sizePicker(c, other) }
            }

            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField(setFilter.map { "Search \($0.name)" } ?? "Name or number", text: $query)
                    .focused($typing)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                if searching {
                    ProgressView().controlSize(.small)
                } else if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Clear search")
                }
            }
            .padding(.horizontal, 12)
            .frame(height: 40)
            .background(.fill.tertiary, in: RoundedRectangle(cornerRadius: 11, style: .continuous))

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    chip("All sets", on: setFilter == nil) { setFilter = nil }
                    if let s = setFilter, !quickSets.contains(s) {
                        chip(s.name, on: true) { setFilter = nil }
                    }
                    ForEach(quickSets) { s in
                        chip(s.name, on: setFilter == s) { setFilter = setFilter == s ? nil : s }
                    }
                    chip("Choose set…", on: false, icon: "line.3.horizontal.decrease") { pickingSet = true }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 10)
        .background(.bar)
        .overlay(alignment: .bottom) { Divider() }
        .animation(.snappy, value: typing)
    }

    private func compare<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(spacing: 5) {
            content()
                .aspectRatio(63.0 / 88.0, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .shadow(color: .black.opacity(0.15), radius: 5, y: 2)
                .frame(maxHeight: .infinity)
            Text(title).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private func chip(_ label: String, on: Bool, icon: String? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                if let icon { Image(systemName: icon).font(.caption2.weight(.bold)) }
                Text(label).lineLimit(1)
            }
            .font(.footnote.weight(.semibold))
            .foregroundStyle(on ? Color.white : Color.primary)
            .padding(.horizontal, 12)
            .frame(height: 30)
            .background(on ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.fill.tertiary), in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private var listTitle: String {
        let q = query.trimmingCharacters(in: .whitespaces)
        if let s = setFilter { return q.isEmpty ? "\(s.name) · \(shown.count) cards" : "Results in \(s.name)" }
        if !q.isEmpty { return "Results" }
        return item.status == .review ? "Close call — tap the right card" : "Best matches"
    }

    // MARK: Actions

    private func pick(_ c: ScanCandidate) {
        withAnimation(.snappy) {
            if let i = item.candidates.firstIndex(where: { $0.id == c.id }) {
                item.choose(i)
            } else {
                item.candidates.insert(c, at: 0)
                item.choose(0)
            }
        }
        typing = false
    }

    private func runSearch() {
        searchTask?.cancel()
        let q = query.trimmingCharacters(in: .whitespaces)
        let set = setFilter?.id
        guard q.count >= 2 || (q.isEmpty && set != nil) || (set != nil && !q.isEmpty) else {
            results = nil
            searching = false
            return
        }
        searching = true
        searchTask = Task {
            if !q.isEmpty { try? await Task.sleep(for: .milliseconds(220)) }
            guard !Task.isCancelled else { return }
            await Catalog.shared.ensureLoaded()
            let found = await Catalog.shared.lookup(q, setId: set, limit: q.isEmpty ? 500 : 80)
            guard !Task.isCancelled else { return }
            withAnimation(.snappy) {
                results = found
                searching = false
            }
        }
    }

    /// Chips for the sets the likely matches come from.
    private func loadQuickSets() async {
        await Catalog.shared.ensureLoaded()
        let all = await Catalog.shared.setOptions()
        var seen = Set<String>()
        var picks: [SetOption] = []
        for c in item.candidates {
            guard let name = c.card.setName, seen.insert(name).inserted, let s = all.first(where: { $0.name == name }) else { continue }
            picks.append(s)
            if picks.count == 5 { break }
        }
        quickSets = picks
    }
}

/// A candidate in the fix list: big enough art to tell printings apart at a glance.
private struct CandidateRow: View {
    let candidate: ScanCandidate
    let selected: Bool

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: candidate.card.imageURL, name: candidate.card.name, game: candidate.card.gameKind, corner: 4)
                .frame(width: 50)
            VStack(alignment: .leading, spacing: 2) {
                Text(candidate.card.name).font(.body.weight(.semibold)).lineLimit(2)
                Text(candidate.card.subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                if let r = candidate.card.rarity { Text(r).font(.caption).foregroundStyle(.tertiary).lineLimit(1) }
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 4) {
                Text(Fmt.money(candidate.card.price)).font(.subheadline.weight(.semibold).monospacedDigit())
                if selected {
                    Image(systemName: "checkmark.circle.fill").font(.body).foregroundStyle(Color.accentColor)
                }
            }
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
    }
}

/// Single-scan result: confirm and add.
///
/// The same shape as the other two review screens (ScanReviewView, BinderPageView): a way back to
/// the camera in the bar, and the add button on a band of its own rather than floating over the
/// list with the rows showing through behind it.
@MainActor
struct SingleResultSheet: View {
    @Bindable var item: ScanItem
    var onAdd: () -> Void
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScanItemEditor(item: item)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Keep scanning") { dismiss() }
                    }
                }
                .safeAreaInset(edge: .bottom) {
                    Button(action: onAdd) {
                        Text(item.choice == nil ? "No match" : "Add to Collection · \(Fmt.money(item.unitValue.map { $0 * Double(item.quantity) }))")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 52)
                    }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.roundedRectangle(radius: 14))
                    .disabled(item.choice == nil)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
                    .background(.bar)
                }
        }
    }
}

/// The scan in the review screen: the small copy at once, then the sharper one from disk.
private struct ScanPhotoView: View {
    let item: ScanItem
    @State private var large: UIImage?

    var body: some View {
        Image(uiImage: large ?? item.photo)
            .resizable()
            .aspectRatio(63.0 / 88.0, contentMode: .fill)
            .task(id: item.id) { large = await item.largePhoto() }
    }
}

/// Printing names for the review screens.
enum Printing {
    static func name(_ v: VariantPrice) -> String { v.label.isEmpty ? "Normal" : v.label }

    /// The printing a scan will be added as, when the card comes in more than one.
    static func shown(_ item: ScanItem, _ c: ScanCandidate) -> String? {
        guard c.variants.count > 1 else { return nil }
        let current = item.variant ?? Catalog.defaultPrinting(c)
        return c.variants.first { $0.variant == current }.map(name)
    }
}

/// One tap to fix what a scan most often gets wrong: the printing (holo, reverse holo…) and how many copies.
private struct QuickFix: View {
    @Bindable var item: ScanItem
    let candidate: ScanCandidate

    private var current: String? { item.variant ?? Catalog.defaultPrinting(candidate) }

    var body: some View {
        HStack(spacing: 10) {
            if candidate.variants.count > 1 {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(candidate.variants, id: \.variant) { v in
                            let on = current == v.variant
                            Button { withAnimation(.snappy) { item.variant = v.variant } } label: {
                                VStack(spacing: 0) {
                                    Text(Printing.name(v)).font(.footnote.weight(.semibold)).lineLimit(1)
                                    Text(item.isChinese ? "No price" : Fmt.money(item.grader == nil ? v.price(for: item.condition) : v.price)).font(.caption2.monospacedDigit()).opacity(0.8)
                                }
                                .foregroundStyle(on ? Color.white : Color.primary)
                                .padding(.horizontal, 10)
                                .frame(height: 40)
                                .background(on ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.fill.tertiary),
                                            in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(Printing.name(v)), \(Fmt.money(item.grader == nil ? v.price(for: item.condition) : v.price))")
                            .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
            } else {
                Text(candidate.variants.first.map(Printing.name) ?? "Normal")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer(minLength: 0)
            }
            CopiesStepper(count: $item.quantity)
        }
        .sensoryFeedback(.selection, trigger: item.variant)
    }
}

/// − ×2 + : how many copies.
struct CopiesStepper: View {
    @Binding var count: Int

    var body: some View {
        HStack(spacing: 0) {
            Button { if count > 1 { count -= 1 } } label: { Image(systemName: "minus").frame(width: 36, height: 40) }
                .disabled(count <= 1)
                .accessibilityLabel("One fewer copy")
            Text("×\(count)")
                .font(.subheadline.weight(.bold).monospacedDigit())
                .frame(minWidth: 30)
                .contentTransition(.numericText())
            Button { if count < 99 { count += 1 } } label: { Image(systemName: "plus").frame(width: 36, height: 40) }
                .accessibilityLabel("One more copy")
        }
        .font(.subheadline.weight(.semibold))
        .buttonStyle(.plain)
        .background(.fill.tertiary, in: Capsule())
        .animation(.snappy, value: count)
        .sensoryFeedback(.increase, trigger: count)
    }
}
