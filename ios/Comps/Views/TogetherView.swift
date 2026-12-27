import SwiftUI
import SwiftData

/// Your collection next to one other collector's. Each copy stays its owner's.
@MainActor
struct TogetherView: View {
    @Environment(\.dismiss) private var dismiss
    @Query(filter: #Predicate<Holding> { $0.isTombstoned == false }) private var holdings: [Holding]
    @AppStorage("together.with") private var picked = ""
    @State private var people: [Trader] = []
    @State private var theirs: [TradeCard] = []
    @State private var tab = Tab.both
    @State private var loading = true
    @State private var failed = false

    private enum Tab: Hashable { case both, mine, theirs, sets }

    private struct SetLine: Identifiable {
        var id: String
        var name: String
        var owned: Int
        var total: Int
        var yours: Int
        var their: Int
    }
    @State private var sets: [MSSetInfo] = []

    /// Sets either of you has started, closest to done between you first (one of each card).
    private var setLines: [SetLine] {
        let mine = MasterSet.ownedMap(holdings)
        var other: [String: Int] = [:]
        for c in theirs where c.language != "zh" { other["\(c.cardId)|\(c.variant ?? "")", default: 0] += max(1, c.quantity) }
        let both = mine.merging(other, uniquingKeysWith: +)
        return sets.compactMap { set in
            let all = MasterSet.progress(set.slots, both, .base)
            guard all.owned > 0 else { return nil }
            return SetLine(id: set.id, name: set.name, owned: all.owned, total: all.total,
                           yours: MasterSet.progress(set.slots, mine, .base).owned, their: MasterSet.progress(set.slots, other, .base).owned)
        }
        .sorted { Double($0.owned) / Double(max(1, $0.total)) > Double($1.owned) / Double(max(1, $1.total)) }
        .prefix(40).map { $0 }
    }

    private struct Line: Identifiable {
        var id: String
        var card: TradeCard
        var yours = 0
        var their = 0
    }

    private var them: Trader? { people.first { $0.userId == picked } ?? people.first }

    /// Cards grouped by the same card, printing, grade and language.
    private var lines: [Line] {
        var all: [String: Line] = [:]
        func key(_ c: TradeCard) -> String { "\(c.cardId)|\(c.variant ?? "")|\(c.grader ?? "")|\(c.grade ?? "")|\(c.language ?? "")" }
        for h in holdings {
            let c = TradeCard(h)
            all[key(c), default: Line(id: key(c), card: c)].yours += c.quantity
        }
        for c in theirs { all[key(c), default: Line(id: key(c), card: c)].their += c.quantity }
        return all.values
            .filter { tab == .both ? $0.yours > 0 && $0.their > 0 : tab == .mine ? $0.their == 0 : $0.yours == 0 }
            .sorted { ($0.card.value ?? 0) > ($1.card.value ?? 0) }
    }

    var body: some View {
        NavigationStack {
            List {
                if !Account.shared.isSignedIn {
                    Text("Sign in under Settings to see collections together.").foregroundStyle(.secondary)
                } else if loading {
                    ProgressView()
                } else if failed {
                    Text("Couldn't load. Check your connection and try again.").foregroundStyle(.secondary)
                } else if let them {
                    Section {
                        if people.count > 1 {
                            Picker("With", selection: $picked) { ForEach(people) { Text($0.displayName).tag($0.userId) } }
                        }
                        let mineTotal = holdings.reduce(0) { $0 + ($1.totalValue ?? 0) }
                        let theirTotal = theirs.reduce(0) { $0 + ($1.value ?? 0) * Double($1.quantity) }
                        LabeledContent("You", value: Fmt.money(mineTotal))
                        LabeledContent(them.displayName, value: Fmt.money(theirTotal))
                        LabeledContent("Together", value: Fmt.money(mineTotal + theirTotal)).fontWeight(.semibold)
                    }
                    Section {
                        Picker("Show", selection: $tab) {
                            Text("Both have").tag(Tab.both)
                            Text("Only you").tag(Tab.mine)
                            Text("Only them").tag(Tab.theirs)
                            Text("Sets").tag(Tab.sets)
                        }
                        .pickerStyle(.segmented)
                        if tab == .sets {
                            ForEach(setLines) { s in
                                LabeledContent {
                                    Text("\(s.owned)/\(s.total)").monospacedDigit()
                                } label: {
                                    Text(s.name)
                                    Text("You \(s.yours) · \(them.displayName) \(s.their) · " + (s.owned == s.total ? "complete between you" : "\(s.total - s.owned) to go"))
                                }
                            }
                        } else {
                            ForEach(lines) { line in row(line, name: them.displayName) }
                            if lines.isEmpty { Text("Nothing here yet").foregroundStyle(.secondary) }
                        }
                    }
                } else {
                    Text("Nobody is sharing a collection yet. Ask the person you collect with to turn it on in their collector profile.")
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Together")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
            .task { await loadPeople() }
            .task(id: them?.userId) { await loadTheirs() }
        }
    }

    private func row(_ line: Line, name: String) -> some View {
        HStack(spacing: 12) {
            CardImage(url: line.card.imageURL, name: line.card.name, game: .pokemon, corner: 4).frame(width: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(line.card.name).lineLimit(1)
                Text(line.card.detail).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                Text([line.yours > 0 ? "You have \(line.yours)" : nil, line.their > 0 ? "\(name) has \(line.their)" : nil].compactMap { $0 }.joined(separator: " · "))
                    .font(.footnote.weight(.medium))
            }
            Spacer()
            Text(Fmt.money(line.card.value)).monospacedDigit()
        }
    }

    private func loadPeople() async {
        guard Account.shared.isSignedIn else { return }
        do {
            people = try await TradeAPI.traders().filter { $0.shareCollection && $0.userId != Account.shared.userID }
        } catch {
            failed = true
        }
        if people.isEmpty { loading = false }
    }

    private func loadTheirs() async {
        guard let id = them?.userId else { return }
        loading = true
        do {
            var cards = try await TradeAPI.sharedCollection(of: id)
            await Catalog.shared.ensureLoaded()
            let answers = await Catalog.shared.prices(cards.map { Catalog.PriceQuery(id: $0.cardId, variant: $0.variant, grader: $0.grader, grade: $0.grade, condition: $0.condition ?? "NM") })
            for i in cards.indices {
                cards[i].value = cards[i].language == "zh" ? nil : answers[i]?.value
                // A copy saved without a printing counts as the regular one, like your own.
                if cards[i].variant == nil { cards[i].variant = answers[i]?.variant }
            }
            theirs = cards
            sets = await Catalog.shared.masterSets()
        } catch {
            failed = true
        }
        loading = false
    }
}
