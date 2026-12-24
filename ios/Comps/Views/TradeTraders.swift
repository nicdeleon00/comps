import SwiftUI
import SwiftData

/// Finding other collectors to trade with.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

/// Used from another file in the Trade set, so not private.
struct TradersSection: View {
    let me: Trader
    @State private var traders: [Trader] = []
    @State private var counts: [String: (have: Int, want: Int)] = [:]
    @State private var matches: [String: TradeMatch] = [:]
    @State private var finding = false
    @State private var found: (card: CardSummary, rows: [TradeCard], traders: [String: Trader])?
    @State private var query = ""
    @State private var browsingCollectors = false

    var body: some View {
        Section {
            Button { browsingCollectors = true } label: { Label("Browse collectors' collections", systemImage: "person.2") }
            Button { finding = true } label: { Label("Find a card: who has it?", systemImage: "magnifyingglass") }
            TextField("Find a trader", text: $query).textInputAutocapitalization(.never)
        }
        .sheet(isPresented: $finding) { CardPicker(query: "") { c in Task { await find(c.card) } } }
        .fullScreenCover(isPresented: $browsingCollectors) { CollectorsView() }
        .task { await load() }
        .onReceive(NotificationCenter.default.publisher(for: .tradeChanged)) { _ in Task { await load() } }

        if let found {
            Section {
                if found.rows.isEmpty {
                    Text("Nobody has it on their trade list yet. Add it to your wants and you'll show up in their matches.").foregroundStyle(.secondary)
                    Button("Add to my wants") { Task { try? await TradeAPI.add("want", [TradeCard(found.card)]) } }
                }
                ForEach(found.rows, id: \.key) { r in
                    if let t = found.traders[r.userId ?? ""] {
                        NavigationLink(value: t) {
                            TraderRow(trader: t, note: [r.grader.map { "\($0) \(r.grade ?? "")" } ?? r.condition, r.quantity > 1 ? "×\(r.quantity)" : nil].compactMap { $0 }.joined(separator: " · "))
                        }
                    }
                }
            } header: {
                HStack { Text("Who has \(found.card.name)"); Spacer(); Button("Clear") { self.found = nil }.font(.caption) }
            }
        }

        let words = query.lowercased().split(separator: " ").map(String.init)
        let shown = traders.filter { t in words.allSatisfy { "\(t.handle) \(t.name ?? "") \(t.area ?? "")".lowercased().contains($0) } }
        let good = shown.filter { matches[$0.userId] != nil }
        let rest = shown.filter { matches[$0.userId] == nil }
        if !good.isEmpty {
            Section("Good matches") {
                ForEach(good) { t in NavigationLink(value: t) { TraderRow(trader: t, counts: counts[t.userId], match: matches[t.userId]) } }
            }
        }
        Section(good.isEmpty ? "Traders" : "Everyone else") {
            if rest.isEmpty && good.isEmpty {
                Text(query.isEmpty ? "No other traders yet. Once friends set up a trading profile they show up here." : "No trader by that name.")
                    .foregroundStyle(.secondary)
            }
            ForEach(rest) { t in NavigationLink(value: t) { TraderRow(trader: t, counts: counts[t.userId]) } }
        }
    }

    private func load() async {
        if Screenshots.on {
            traders = TradeSample.traders
            counts = [TradeSample.misty.userId: (3, 1), TradeSample.brock.userId: (1, 0)]
            matches = [TradeSample.misty.userId: TradeMatch(userId: TradeSample.misty.userId, theyHave: 0, theyWant: 1)]
            return
        }
        do {
            async let list = TradeAPI.traders()
            async let c = TradeAPI.listCounts()
            async let m = TradeAPI.matches()
            traders = try await list.filter { $0.userId != me.userId }
            counts = (try? await c) ?? [:]
            matches = Dictionary(((try? await m) ?? []).map { ($0.userId, $0) }, uniquingKeysWith: { a, _ in a })
        } catch {}
    }

    private func find(_ card: CardSummary) async {
        do {
            let rows = try await TradeAPI.whoHas(card.id).filter { $0.userId != me.userId }
            let ts = try await TradeAPI.traders(ids: Array(Set(rows.compactMap(\.userId))))
            found = (card, rows, Dictionary(ts.map { ($0.userId, $0) }, uniquingKeysWith: { a, _ in a }))
        } catch {}
    }
}

private struct TraderRow: View {
    let trader: Trader
    var counts: (have: Int, want: Int)? = nil
    var match: TradeMatch? = nil
    var note: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            TraderAvatar(trader: trader)
            VStack(alignment: .leading, spacing: 2) {
                Text(trader.displayName).font(.headline)
                Text("@\(trader.handle)\(trader.area.map { " · \($0)" } ?? "")").font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                if let match {
                    Text([match.theyHave > 0 ? "Has \(match.theyHave) you want" : nil, match.theyWant > 0 ? "Wants \(match.theyWant) you have" : nil].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption.weight(.semibold)).foregroundStyle(Color.up)
                }
            }
            Spacer(minLength: 6)
            if let note {
                Text(note).font(.caption).foregroundStyle(.secondary)
            } else if let counts, counts.have > 0 {
                Text("\(counts.have) for trade").font(.caption).foregroundStyle(.secondary)
            } else if trader.shareCollection {
                Text("Collection shared").font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }
}
