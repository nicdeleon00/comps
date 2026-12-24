import SwiftUI
import SwiftData

/// The cards you have up for trade, and the ones you want.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

/// Used from another file in the Trade set, so not private.
struct MyListSection: View {
    let me: Trader
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @State private var cards: [TradeCard] = []
    @State private var kind = "have"
    @State private var pickingMine = false
    @State private var pickingAny = false
    @State private var share: Bool
    @State private var busy = false
    @State private var confirmAll = false

    init(me: Trader) {
        self.me = me
        _share = State(initialValue: me.shareCollection)
    }

    var body: some View {
        let rows = cards.filter { $0.kind == kind }
        Section {
            Toggle(isOn: $share) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Share my whole collection")
                    Text(share ? "Traders can see every card in your collection, never what you paid or your notes." : "Off: traders only see the cards on your list.")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            .onChange(of: share) { _, on in
                Task { try? await TradeAPI.saveProfile(handle: me.handle, name: me.name ?? "", area: me.area ?? "", bio: me.bio ?? "", share: on, existing: true) }
            }
        }
        .task { await load() }
        .onReceive(NotificationCenter.default.publisher(for: .tradeChanged)) { _ in Task { await load() } }
        .sheet(isPresented: $pickingMine) {
            HoldingPicker(title: "Add from your collection", hidden: Set(cards.filter { $0.kind == "have" }.compactMap(\.holdingId))) { picked in
                Task { try? await TradeAPI.add("have", picked) }
            }
        }
        .sheet(isPresented: $pickingAny) { CardPicker(query: "") { c in Task { try? await TradeAPI.add(kind, [TradeCard(c.card)]) } } }
        .confirmationDialog("List your whole collection for trade?", isPresented: $confirmAll, titleVisibility: .visible) {
            Button("List \(unlisted.count) cards") { Task { await listEverything() } }
        } message: {
            Text("You can take any of them off the list later.")
        }

        Section {
            Picker("List", selection: $kind) {
                Text("For trade (\(cards.filter { $0.kind == "have" }.count))").tag("have")
                Text("Wanted (\(cards.filter { $0.kind == "want" }.count))").tag("want")
            }
            .pickerStyle(.segmented)
            // Only cards you have scanned in can go up for trade; wants can be any card.
            if kind == "have" {
                Button { pickingMine = true } label: { Label("Add from my collection", systemImage: "square.stack.3d.up") }
            } else {
                Button { pickingAny = true } label: { Label("Add a card", systemImage: "plus") }
            }
            if kind == "have" && !unlisted.isEmpty {
                Button { confirmAll = true } label: { Label("List my whole collection", systemImage: "rectangle.stack.badge.plus") }.disabled(busy)
            }
        } footer: {
            let total = TradeAPI.total(rows)
            Text(kind == "have" ? "Only cards you've scanned in can go up for trade, so nobody offers for a card you don't have.\(rows.isEmpty ? "" : " Worth \(Fmt.money(total)).")" : "Cards you're looking for. Traders who have them show up under Good matches.")
        }

        Section {
            if rows.isEmpty {
                Text(kind == "have" ? "Nothing listed for trade yet." : "No wants yet.").foregroundStyle(.secondary)
            }
            ForEach(rows, id: \.key) { c in
                TradeCardRow(card: c)
                    .swipeActions { Button(role: .destructive) { Task { try? await TradeAPI.remove([c.id].compactMap { $0 }) } } label: { Label("Remove", systemImage: "trash") } }
            }
        }
    }

    private var unlisted: [Holding] {
        let listed = Set(cards.filter { $0.kind == "have" }.compactMap(\.holdingId))
        return holdings.filter { !listed.contains($0.id.uuidString.lowercased()) }
    }

    private func load() async {
        if Screenshots.on { cards = await TradeAPI.withValues(TradeSample.myList); return }
        guard let list = try? await TradeAPI.list(of: me.userId) else { return }
        cards = await TradeAPI.withValues(list)
    }

    private func listEverything() async {
        busy = true
        defer { busy = false }
        try? await TradeAPI.add("have", unlisted.map { TradeCard($0) })
    }
}

struct TradeCardRow: View {
    let card: TradeCard
    var badge: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: card.imageURL, name: card.name, game: .pokemon, corner: 4).frame(width: 42)
                .chineseBanner(card.language == "zh")
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(card.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                    if card.quantity > 1 { Text("×\(card.quantity)").font(.caption.weight(.semibold)).foregroundStyle(.secondary) }
                }
                Text(card.detail).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                if let badge {
                    Text(badge).font(.caption2.weight(.bold)).foregroundStyle(.white)
                        .padding(.horizontal, 6).padding(.vertical, 2)
                        .background(Color.up, in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                }
            }
            Spacer(minLength: 6)
            Text(card.value.map { Fmt.money($0 * Double(card.quantity)) } ?? "—").font(.subheadline.weight(.semibold)).monospacedDigit()
        }
    }
}

/// Choose cards from your own collection.
struct HoldingPicker: View {
    let title: String
    var hidden: Set<String> = []
    var onDone: ([TradeCard]) -> Void
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @State private var picked: Set<UUID> = []
    @State private var query = ""

    var body: some View {
        let words = query.lowercased().split(separator: " ").map(String.init)
        let shown = holdings.filter { !hidden.contains($0.id.uuidString.lowercased()) }
            .filter { h in words.allSatisfy { "\(h.name) \(h.setName ?? "") \(h.number ?? "")".lowercased().contains($0) } }
            .sorted { ($0.totalValue ?? 0) > ($1.totalValue ?? 0) }
        NavigationStack {
            List {
                if shown.isEmpty {
                    Text(holdings.isEmpty ? "Your collection is empty. Use Any card instead." : "No cards match.").foregroundStyle(.secondary)
                }
                ForEach(shown) { h in
                    Button {
                        if picked.contains(h.id) { picked.remove(h.id) } else { picked.insert(h.id) }
                    } label: {
                        HStack {
                            TradeCardRow(card: TradeCard(h))
                            Image(systemName: picked.contains(h.id) ? "checkmark.circle.fill" : "circle")
                                .font(.title3).foregroundStyle(picked.contains(h.id) ? Color.accentColor : Color.secondary.opacity(0.5))
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .listStyle(.plain)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search your cards")
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(picked.isEmpty ? "Add" : "Add \(picked.count)") {
                        onDone(holdings.filter { picked.contains($0.id) }.map { TradeCard($0) })
                        dismiss()
                    }
                    .disabled(picked.isEmpty)
                }
            }
        }
    }
}
