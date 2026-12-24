import SwiftUI
import SwiftData

/// Putting an offer together, card for card.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

struct OfferComposer: View {
    let other: Trader
    var initialGive: [TradeCard] = []
    var initialGet: [TradeCard] = []
    var initialCash: Double = 0
    var counterOf: String? = nil
    var theirCards: [TradeCard]? = nil
    var onSent: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var give: [TradeCard] = []
    @State private var get: [TradeCard] = []
    @State private var cashMode = "none"
    @State private var cash = ""
    @State private var message = ""
    @State private var their: [TradeCard] = []
    @State private var pickingMine = false
    @State private var pickingAny: String?
    @State private var busy = false
    @State private var error: String?
    @State private var started = false

    private var cashValue: Double { cashMode == "none" ? 0 : (Double(cash.replacingOccurrences(of: ",", with: ".")) ?? 0) * (cashMode == "add" ? 1 : -1) }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if give.isEmpty { Text("No cards yet").foregroundStyle(.secondary) }
                    ForEach($give, id: \.key) { $c in EditableLine(card: $c) }
                        .onDelete { give.remove(atOffsets: $0) }
                    Button { pickingMine = true } label: { Label("From my collection", systemImage: "square.stack.3d.up") }
                    Button { pickingAny = "give" } label: { Label("Any card", systemImage: "plus") }
                } header: {
                    SideHeader(title: "You give", total: TradeAPI.total(give))
                }

                Section {
                    if get.isEmpty { Text("No cards yet").foregroundStyle(.secondary) }
                    ForEach($get, id: \.key) { $c in EditableLine(card: $c) }
                        .onDelete { get.remove(atOffsets: $0) }
                    Button { pickingAny = "get" } label: { Label("Any card", systemImage: "plus") }
                    let suggestions = their.filter { c in !get.contains { $0.same(c) } }.prefix(24)
                    if !suggestions.isEmpty {
                        // Plain rows, not a horizontal strip: a sideways scroller inside a List row can swallow the drag.
                        ForEach(Array(suggestions), id: \.key) { c in
                            Button { withAnimation(.snappy) { var one = c; one.quantity = 1; get.append(one) } } label: {
                                HStack {
                                    TradeCardRow(card: c)
                                    Image(systemName: "plus.circle.fill").font(.title3).foregroundStyle(Color.accentColor)
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } header: {
                    SideHeader(title: "You get from \(other.displayName)", total: TradeAPI.total(get))
                } footer: {
                    if !their.isEmpty { Text("Tap one of their cards to ask for it.") }
                }

                Section("Cash") {
                    Picker("Cash", selection: $cashMode) {
                        Text("No cash").tag("none")
                        Text("I add").tag("add")
                        Text("I ask for").tag("ask")
                    }
                    .pickerStyle(.segmented)
                    if cashMode != "none" {
                        HStack {
                            Text("$").foregroundStyle(.secondary)
                            TextField("0", text: $cash).keyboardType(.decimalPad)
                        }
                    }
                }

                Section {
                    TradeBalance(give: TradeAPI.total(give) + max(0, cashValue), get: TradeAPI.total(get) + max(0, -cashValue))
                }

                Section {
                    TextField("Condition notes, where to meet, shipping…", text: $message, axis: .vertical).lineLimit(2...5)
                } header: {
                    Text("Message (optional)")
                } footer: {
                    Text("Values are today's market prices. \(other.displayName) can accept, decline or counter. Nothing changes in either collection.")
                }

                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange) }
                }
            }
            .navigationTitle(counterOf == nil ? "Offer to \(other.displayName)" : "Counteroffer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(busy ? "Sending…" : "Send") { Task { await send() } }
                        .bold()
                        .disabled(busy || (give.isEmpty && get.isEmpty))
                }
            }
            .sheet(isPresented: $pickingMine) {
                HoldingPicker(title: "Cards you'll give") { cards in add(cards, to: "give") }
            }
            .sheet(item: Binding(get: { pickingAny.map { PickSide(side: $0) } }, set: { pickingAny = $0?.side })) { p in
                CardPicker(query: "") { c in add([TradeCard(c.card)], to: p.side) }
            }
            .task {
                guard !started else { return }
                started = true
                give = await TradeAPI.withValues(initialGive)
                get = await TradeAPI.withValues(initialGet)
                if initialCash != 0 { cashMode = initialCash > 0 ? "add" : "ask"; cash = String(format: "%g", abs(initialCash)) }
                if let theirCards { their = theirCards } else { await loadTheirs() }
            }
        }
    }

    private struct PickSide: Identifiable { let side: String; var id: String { side } }

    private func add(_ cards: [TradeCard], to side: String) {
        Task {
            let valued = await TradeAPI.withValues(cards.map { var c = $0; c.quantity = 1; return c })
            withAnimation(.snappy) {
                if side == "give" { give += valued.filter { c in !give.contains { $0.same(c) } } }
                else { get += valued.filter { c in !get.contains { $0.same(c) } } }
            }
        }
    }

    private func loadTheirs() async {
        guard let list = try? await TradeAPI.list(of: other.userId) else { return }
        var cards = list.filter { $0.kind == "have" }
        if other.shareCollection, let c = try? await TradeAPI.sharedCollection(of: other.userId) { cards += c }
        their = await TradeAPI.withValues(cards)
    }

    private func send() async {
        busy = true
        defer { busy = false }
        do {
            try await TradeAPI.send(to: other.userId, give: give, get: get, cash: cashValue, message: message, counterOf: counterOf)
            onSent()
            dismiss()
        } catch {
            self.error = TradeAPI.friendly(error)
        }
    }
}

/// Used from another file in the Trade set, so not private.
struct SideHeader: View {
    let title: String
    let total: Double
    var body: some View {
        HStack { Text(title); Spacer(); Text(Fmt.money(total)).monospacedDigit() }
    }
}

private struct EditableLine: View {
    @Binding var card: TradeCard
    var body: some View {
        HStack(spacing: 10) {
            CardImage(url: card.imageURL, name: card.name, game: .pokemon, corner: 4).frame(width: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(card.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                Text(card.detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 4)
            Stepper("×\(card.quantity)", value: $card.quantity, in: 1...99).labelsHidden().fixedSize()
            VStack(alignment: .trailing, spacing: 0) {
                Text(card.value.map { Fmt.money($0 * Double(card.quantity)) } ?? "—").font(.subheadline.weight(.semibold)).monospacedDigit()
                if card.quantity > 1 { Text("×\(card.quantity)").font(.caption2).foregroundStyle(.secondary) }
            }
            .frame(minWidth: 58, alignment: .trailing)
        }
    }
}

/// Who gives more: a bar and a plain verdict.
struct TradeBalance: View {
    let give: Double
    let get: Double

    var body: some View {
        let total = max(give + get, 1)
        let diff = give - get
        let even = abs(diff) <= max(1, total * 0.03)
        VStack(spacing: 8) {
            GeometryReader { geo in
                HStack(spacing: 2) {
                    Capsule().fill(Color.accentColor).frame(width: max(4, geo.size.width * give / total))
                    Capsule().fill(Color.up).frame(width: max(4, geo.size.width * get / total))
                }
            }
            .frame(height: 8)
            .animation(.snappy, value: give)
            .animation(.snappy, value: get)
            HStack {
                VStack(alignment: .leading, spacing: 1) { Text("You give").font(.caption).foregroundStyle(.secondary); Text(Fmt.money(give)).bold().monospacedDigit() }
                Spacer()
                Text(even ? "About even" : diff > 0 ? "You give \(Fmt.money(diff)) more" : "You get \(Fmt.money(-diff)) more")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(even ? Color.up : diff > 0 ? Color.orange : Color.accentColor)
                    .multilineTextAlignment(.center)
                Spacer()
                VStack(alignment: .trailing, spacing: 1) { Text("You get").font(.caption).foregroundStyle(.secondary); Text(Fmt.money(get)).bold().monospacedDigit() }
            }
        }
        .padding(.vertical, 4)
    }
}
