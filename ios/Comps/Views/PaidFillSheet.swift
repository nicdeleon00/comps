import SwiftUI
import SwiftData

/// "What you paid" (docs/design/profit.md): the copies with no price paid, most valuable first,
/// each with a field. A typed price is saved when you leave the field; empty stays empty.
/// Nothing is ever filled in for you.
@MainActor
struct PaidFillSheet: View {
    /// Called with how many cards got a price paid.
    var onDone: (Int) -> Void

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false && $0.costBasis == nil }) private var missing: [Holding]
    /// The list is fixed when the sheet opens, so rows don't jump away while you type.
    @State private var rows: [Holding] = []
    @State private var saved = 0

    var body: some View {
        NavigationStack {
            List {
                if rows.isEmpty {
                    Text("Every card has a price paid.").foregroundStyle(.secondary)
                } else {
                    Section {
                        ForEach(rows) { h in PaidRow(holding: h) { saved += h.quantity } }
                    } header: {
                        Text("Only you see this. Leave a card empty if you don't know.").textCase(nil)
                    }
                }
            }
            .navigationTitle("What you paid")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { finish() } } }
        }
        .onAppear { rows = missing.sorted { ($0.totalValue ?? 0) > ($1.totalValue ?? 0) } }
    }

    private func finish() {
        // Ends editing, so the field being typed in saves first.
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        try? context.save()
        Portfolio.snapshot(context: context)
        CollectionSync.shared.syncSoon(context)
        onDone(saved)
        dismiss()
    }
}

private struct PaidRow: View {
    let holding: Holding
    var onSaved: () -> Void
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: URL(string: holding.imageURL ?? ""), name: holding.name, game: holding.gameKind)
                .frame(width: 36)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(Jumbo.name(holding.name, setName: holding.setName)).font(.subheadline.weight(.semibold)).lineLimit(1)
                Text(holding.subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                TextField("Paid each", text: $text)
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing)
                    .focused($focused)
                    .frame(width: 96, height: 44)
                    .accessibilityLabel("Paid each for \(holding.name)")
                if let v = holding.unitValue {
                    Text("Market \(Fmt.money(v))").font(.caption).foregroundStyle(.secondary).monospacedDigit()
                }
            }
        }
        .onChange(of: focused) { _, now in if !now { save() } }
        .onSubmit(save)
    }

    private func save() {
        guard holding.costBasis == nil, let v = CSVMoneyParse.parse(text) else { return }
        holding.costBasis = v
        holding.touch()
        onSaved()
    }
}

/// "$1,980.50" → 1980.5; empty or junk is nil (never 0).
enum CSVMoneyParse {
    static func parse(_ s: String) -> Double? {
        let t = s.replacingOccurrences(of: "$", with: "").replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty, let d = Double(t), d.isFinite, d >= 0 else { return nil }
        return d
    }
}
