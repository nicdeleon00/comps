import SwiftUI

/// "Watch this card" (docs/design/wishlist.md): an optional target price, and an alert when the
/// market price gets there. The same sheet as the website's.
@MainActor
struct WatchSheet: View {
    let card: CardSummary
    var variant: String?
    /// Today's raw Near Mint market price for the printing shown, if there is one.
    var market: Double?

    @Environment(\.dismiss) private var dismiss
    @State private var target = ""
    @State private var alert = true
    @FocusState private var focused: Bool

    private var list: Watchlist { Watchlist.shared }
    private var watched: Bool { list.isWatched(card.id) }
    private var targetValue: Double? { CSVMoney.parse(target) }
    private var signedIn: Bool { Account.shared.isSignedIn }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(Jumbo.name(card.name, setName: card.setName)).font(.headline)
                        Text(market.map { "Today: \(Fmt.money($0)) market, raw · Near Mint" } ?? "No market price yet")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
                Section {
                    HStack {
                        Text("Target price")
                        Spacer()
                        TextField("Optional", text: $target)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .focused($focused)
                            .frame(maxWidth: 140)
                    }
                    if targetValue != nil {
                        Toggle("Alert me when it's at or under this price", isOn: $alert)
                            .disabled(!signedIn)
                    }
                } footer: {
                    if targetValue != nil && !signedIn { Text("Sign in to get alerts.") }
                    else if targetValue != nil && alert && list.alertTopic == nil { Text("Set up alerts in Settings to get them on your phone.") }
                }
                if watched {
                    Section {
                        Button("Stop watching", role: .destructive) {
                            list.stopWatching(card.id)
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle("Watch this card")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        list.watch(card.id, variant: variant, target: targetValue, alert: alert && signedIn)
                        dismiss()
                    }
                    .disabled(!target.trimmingCharacters(in: .whitespaces).isEmpty && targetValue == nil)
                }
            }
            .onAppear {
                if let item = list.item(card.id) {
                    target = item.target.map { CSVMoney.format($0) } ?? ""
                    alert = item.target == nil || item.alert
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// A typed amount: "$1,980.50" → 1980.5. Empty or junk is nil, never 0.
enum CSVMoney {
    static func parse(_ s: String) -> Double? {
        let t = s.replacingOccurrences(of: "$", with: "").replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty, let d = Double(t), d.isFinite, d > 0 else { return nil }
        return d
    }

    static func format(_ d: Double) -> String {
        d.rounded() == d ? String(Int(d)) : String(format: "%.2f", d)
    }
}
