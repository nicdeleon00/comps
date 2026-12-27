import SwiftUI
import SwiftData

/// Import cards from a CSV file (docs/design/csv.md): read, review, add. Import only adds:
/// it never changes or removes a card already in the collection, and everything it adds shares
/// one add time, so History's "Remove all" undoes it in one go.
@MainActor
struct ImportSheet: View {
    let text: String
    /// Set when the file couldn't be opened at all, or is too big to load.
    var failure: CSVImport.Failure? = nil
    /// Called with the number of cards added.
    var onDone: (Int) -> Void

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]

    private enum Phase { case preparing, reading(Int), failed(String), review(CSVImport.Format, Int) }
    private enum Tab: Hashable { case ready, check, missing }

    @State private var phase: Phase = .preparing
    @State private var matches: [ImportMatch] = []
    @State private var tab: Tab = .ready
    @State private var skipOwned = true

    var body: some View {
        NavigationStack {
            Group {
                switch phase {
                case .preparing: progress("Getting the card list ready…")
                case .reading(let n): progress("Reading \(n.formatted()) rows…")
                case .failed(let message):
                    ContentUnavailableView {
                        Label("Can't import this file", systemImage: "doc.questionmark")
                    } description: { Text(message) }
                case let .review(format, count): review(format, count)
                }
            }
            .navigationTitle("Import cards")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .task { await load() }
    }

    private func progress(_ text: String) -> some View {
        VStack(spacing: 12) {
            ProgressView()
            Text(text).font(.subheadline).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func load() async {
        if let failure { phase = .failed(failure.rawValue); return }
        let format: CSVImport.Format
        let rows: [CSVImport.Row]
        switch CSVImport.read(text) {
        case .success(let r): format = r.format; rows = r.rows
        case .failure(let e): phase = .failed(e.rawValue); return
        }
        phase = .preparing
        await Catalog.shared.ensureLoaded()
        phase = .reading(rows.count)
        matches = await Catalog.shared.importMatch(rows)
        phase = .review(format, rows.count)
    }

    // MARK: Review

    /// Same card, printing, condition and grade as one already in the collection.
    private var ownedKeys: Set<String> {
        Set(holdings.map { key($0.cardID, $0.variant, $0.condition, $0.grader, $0.grade) })
    }

    private func key(_ id: String, _ variant: String?, _ condition: String, _ grader: String?, _ grade: String?) -> String {
        [id, variant ?? "", condition.uppercased(), grader?.uppercased() ?? "", grade ?? ""].joined(separator: "|")
    }

    private func owned(_ m: ImportMatch, _ keys: Set<String>) -> Bool {
        guard let c = m.card else { return false }
        return keys.contains(key(c.id, m.variant, m.row.condition, m.row.grader, m.row.grade))
    }

    private func cards(_ list: [ImportMatch]) -> Int { list.reduce(0) { $0 + ($1.row.quantity ?? 0) } }

    @ViewBuilder private func review(_ format: CSVImport.Format, _ count: Int) -> some View {
        let keys = ownedKeys
        let ready = matches.filter { $0.status == .ready }
        let check = matches.filter { $0.status == .check }
        let missing = matches.filter { $0.status == .missing }
        let toAdd = ready.filter { !(skipOwned && owned($0, keys)) }
        let adding = cards(toAdd)
        let shown = tab == .ready ? ready : tab == .check ? check : missing
        List {
            Section {
                Text("\(format.rawValue) · \(count.formatted()) row\(count == 1 ? "" : "s")")
                    .font(.subheadline).foregroundStyle(.secondary)
                    .listRowSeparator(.hidden)
                ChipBar(options: [(Tab.ready, "Ready \(cards(ready).formatted())"), (Tab.check, "Check \(cards(check).formatted())"),
                                  (Tab.missing, "Not found \(missing.count.formatted())")], selection: $tab, grow: 4)
                    // The 8 pt the chips grew by is the 8 pt this row's insets gave up, so the row is
                    // the height it always was and the capsules are drawn where they always were.
                    .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
                    .listRowSeparator(.hidden)
                Toggle("Skip cards I already have", isOn: $skipOwned)
                    .font(.subheadline)
            }
            Section {
                ForEach(shown) { m in
                    row(m, owned: skipOwned && owned(m, keys))
                        .swipeActions(edge: .trailing) {
                            if m.status == .check {
                                Button(role: .destructive) { matches.removeAll { $0.id == m.id } } label: { Label("Remove", systemImage: "xmark") }
                            }
                        }
                }
                if shown.isEmpty {
                    Text(tab == .ready ? "No rows matched a card exactly." : tab == .check ? "Nothing needs a check." : "Every row was found.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            } footer: {
                if tab == .check, !check.isEmpty {
                    Text("These matched loosely and aren't added. Swipe to remove one, or fix the file and import it again.")
                }
            }
        }
        .listStyle(.insetGrouped)
        .safeAreaInset(edge: .bottom) {
            Button { add(toAdd) } label: {
                Text(adding == 0 ? "Nothing to add" : "Add \(adding.formatted()) card\(adding == 1 ? "" : "s")")
                    .font(.headline).lineLimit(1)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.borderedProminent)
            .disabled(adding == 0)
            .padding(.horizontal, 16).padding(.vertical, 10)
            .background(.bar)
        }
    }

    @ViewBuilder private func row(_ m: ImportMatch, owned: Bool) -> some View {
        if m.status == .check {
            rowContent(m, owned: owned)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Needs a check: \(m.card?.name ?? m.row.name). From file: \(m.row.line)")
        } else {
            rowContent(m, owned: owned).accessibilityElement(children: .combine)
        }
    }

    private func rowContent(_ m: ImportMatch, owned: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let card = m.card {
                CardRow(card: card) {
                    VStack(alignment: .trailing, spacing: 3) {
                        Text("×\(m.row.quantity ?? 0)").font(.subheadline.weight(.semibold)).monospacedDigit()
                        GradeBadge(grader: m.row.grader, grade: m.row.grade, condition: m.row.condition)
                    }
                }
                .opacity(owned ? 0.45 : 1)
                if owned { Text("Already in your collection").font(.caption).foregroundStyle(.secondary) }
            } else {
                Text(m.row.name.isEmpty ? "No name" : m.row.name).font(.body.weight(.semibold)).lineLimit(1)
            }
            if m.status != .ready || !m.reasons.isEmpty {
                if m.status != .ready { Text("File: \"\(m.row.line)\"").font(.caption).foregroundStyle(.tertiary).lineLimit(2) }
                ForEach(m.reasons, id: \.self) { Text($0).font(.caption).foregroundStyle(.secondary) }
            }
        }
    }

    // MARK: Adding

    /// Adds the Ready rows as new holdings, all with the same add time (one History entry).
    private func add(_ list: [ImportMatch]) {
        let now = Date()
        var added = 0
        for m in list {
            guard let card = m.card, let quantity = m.row.quantity else { continue }
            let h = Holding(cardID: card.id, game: card.game, name: card.name, setName: card.setName, number: card.number,
                            imageURL: ImageURL.original(card.image), variant: m.variant, grader: m.row.grader, grade: m.row.grade,
                            condition: m.row.grader != nil ? "NM" : m.row.condition, quantity: quantity, costBasis: m.row.paid,
                            acquiredAt: m.row.date ?? now, notes: m.row.notes)
            h.createdAt = now
            h.updatedAt = now
            h.language = m.row.language == "zh" ? "zh" : nil
            h.customValue = m.row.myValue
            context.insert(h)
            added += quantity
        }
        try? context.save()
        Task { await Portfolio.reprice(context: context) }
        CollectionSync.shared.syncSoon(context)
        onDone(added)
        dismiss()
    }
}

/// A picked file's text, read once (Identifiable for `.sheet(item:)`).
struct ImportFile: Identifiable {
    let id = UUID()
    var text = ""
    var failure: CSVImport.Failure?

    /// Reads the picked file. Files over the limit, or that can't be read, still open the sheet,
    /// which then shows the spec's message for them.
    static func read(_ result: Result<URL, Error>) -> ImportFile? {
        guard case .success(let url) = result else { return nil }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        // Over 5 MB: not loaded at all.
        if size > CSVImport.maxBytes { return ImportFile(failure: .tooBig) }
        guard let data = try? Data(contentsOf: url),
              let text = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .isoLatin1) else { return ImportFile(failure: .unreadable) }
        return ImportFile(text: text)
    }
}
