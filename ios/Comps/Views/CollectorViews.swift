import SwiftUI
import SwiftData

/// "Record a sale" and "Give to…" for a card you own. Signed in only.
@MainActor
struct HoldingActions: View {
    let holding: Holding
    var onDone: () -> Void
    @Environment(\.modelContext) private var context
    @State private var people: [Trader] = []
    @State private var selling = false
    @State private var sendingTo: Trader?
    @State private var message: String?

    var body: some View {
        if Account.shared.isSignedIn {
            Section {
                Button("Record a sale") { selling = true }
                if !people.isEmpty {
                    Menu("Give to…") { ForEach(people) { t in Button(t.displayName) { sendingTo = t } } }
                }
            } footer: {
                if let message { Text(message) }
            }
            .task {
                people = ((try? await TradeAPI.traders()) ?? []).filter { $0.shareCollection && $0.userId != Account.shared.userID }
            }
            .sheet(isPresented: $selling) { SellView(holding: holding, onDone: onDone) }
            .confirmationDialog("Give one copy to \(sendingTo?.displayName ?? "them")?", isPresented: Binding(get: { sendingTo != nil }, set: { if !$0 { sendingTo = nil } }), titleVisibility: .visible, presenting: sendingTo) { t in
                Button("Send") { give(t) }
            } message: { _ in
                Text("It moves when they accept, with what you paid.")
            }
        }
    }

    private func give(_ t: Trader) {
        Task {
            // The card has to be in the account first.
            await CollectionSync.shared.sync(context)
            do {
                try await CollectorAPI.give(holding: holding.id.uuidString.lowercased(), to: t.userId, copies: 1)
                message = "Sent. It moves when \(t.displayName) accepts."
            } catch {
                message = TradeAPI.friendly(error)
            }
        }
    }
}

@MainActor
private struct SellView: View {
    let holding: Holding
    var onDone: () -> Void
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var price = ""
    @State private var fees = ""
    @State private var quantity = 1
    @State private var date = Date()
    @State private var saving = false
    @State private var message: String?

    private func number(_ s: String) -> Double? { Double(s.replacingOccurrences(of: "$", with: "").replacingOccurrences(of: ",", with: "")) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Sold for (each)", text: $price).keyboardType(.decimalPad)
                    TextField("Fees and shipping (total)", text: $fees).keyboardType(.decimalPad)
                    if holding.quantity > 1 { Stepper("How many: \(quantity) of \(holding.quantity)", value: $quantity, in: 1...holding.quantity) }
                    DatePicker("Sold on", selection: $date, displayedComponents: .date)
                } footer: {
                    Text(message ?? holding.costBasis.map { "You paid \(Fmt.money($0)) each." } ?? "You didn't record what you paid, so no profit is worked out.")
                }
            }
            .navigationTitle("Record a sale")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.disabled(saving || (number(price) ?? -1) < 0) }
            }
        }
    }

    /// The sale is written down first; only then do the copies leave the collection.
    private func save() {
        guard let each = number(price) else { return }
        saving = true
        let sold = min(quantity, holding.quantity)
        Task {
            do {
                try await CollectorAPI.record(holding, quantity: sold, price: each, fees: number(fees) ?? 0, date: date)
            } catch {
                message = "Couldn't save the sale. Nothing was changed."
                saving = false
                return
            }
            dismiss()
            onDone()
            Celebration.shared.sold(Fmt.money(each * Double(sold) - (number(fees) ?? 0)))
            if sold >= holding.quantity {
                Portfolio.remove(holding, context: context)
            } else {
                holding.quantity -= sold
                holding.touch()
                try? context.save()
                Portfolio.snapshot(context: context)
                CollectionSync.shared.syncSoon(context)
            }
        }
    }
}

/// Cards you sold: what came in and what you made. Swipe to undo.
@MainActor
struct SalesView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var sales: [Sale] = []
    @State private var status: String? = "Loading…"

    var body: some View {
        NavigationStack {
            List {
                if let status { Text(status).foregroundStyle(.secondary) }
                if !sales.isEmpty {
                    Section {
                        LabeledContent("Received after fees", value: Fmt.money(sales.reduce(0) { $0 + $1.received }))
                        LabeledContent("Profit (where you recorded the cost)", value: Fmt.money(sales.compactMap(\.made).reduce(0, +)))
                    }
                    ForEach(sales) { s in
                        LabeledContent {
                            VStack(alignment: .trailing) {
                                Text(Fmt.money(s.received))
                                // The money colours, not the system's bright pair: every other gain
                                // and loss in the app is Color.up / Color.down, and these sat beside
                                // them reading as a different kind of thing (docs/design/system.md).
                                if let made = s.made { Text(Fmt.money(made)).font(.footnote).foregroundStyle(made >= 0 ? Color.up : Color.down) }
                            }
                        } label: {
                            Text(s.quantity > 1 ? "\(s.quantity)× \(s.name)" : s.name)
                            Text([s.setName, s.number.map { "#\($0)" }, s.soldAt].compactMap { $0 }.joined(separator: " · "))
                        }
                        .swipeActions { Button("Undo") { undo(s) } }
                    }
                }
            }
            .navigationTitle("Sales")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
            .task { await load() }
        }
    }

    private func load() async {
        guard Account.shared.isSignedIn else { status = "Sign in under Settings to see your sales."; return }
        do {
            sales = try await CollectorAPI.sales()
            status = sales.isEmpty ? "No sales yet. Open a card you own, edit it, then Record a sale." : nil
        } catch {
            status = "Couldn't load. Check your connection and try again."
        }
    }

    private func undo(_ s: Sale) {
        Task {
            do { try await CollectorAPI.markUndone(s.id) } catch { status = "Couldn't undo. Try again."; return }
            let h = Holding(cardID: s.cardId, game: "pokemon", name: s.name, setName: s.setName, number: s.number, imageURL: s.image,
                            variant: s.variant, grader: s.grader, grade: s.grade, condition: s.condition, quantity: s.quantity,
                            costBasis: s.cost, acquiredAt: Date(), notes: nil, unitValue: nil)
            h.language = s.language
            context.insert(h)
            try? context.save()
            sales.removeAll { $0.id == s.id }
            await Portfolio.refreshPrices(context: context)
        }
    }
}

/// Cards waiting to change hands.
@MainActor
struct GiftsView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var gifts: [Gift] = []
    @State private var names: [String: String] = [:]
    @State private var status: String? = "Loading…"

    var body: some View {
        NavigationStack {
            List {
                if let status { Text(status).foregroundStyle(.secondary) }
                ForEach(gifts) { g in
                    let forMe = g.toUser == Account.shared.userID
                    let who = names[forMe ? g.fromUser : g.toUser] ?? "Someone"
                    let what = (g.quantity > 1 ? "\(g.quantity)× " : "") + g.name + (g.number.map { " #\($0)" } ?? "")
                    VStack(alignment: .leading, spacing: 8) {
                        Text(forMe ? "\(who) wants to give you \(what)" : "Waiting for \(who) to accept \(what)")
                        HStack {
                            if forMe {
                                Button("Accept") { answer(g, "accepted") }.buttonStyle(.borderedProminent)
                                Button("No thanks") { answer(g, "declined") }.buttonStyle(.bordered)
                            } else {
                                Button("Cancel") { answer(g, "cancelled") }.buttonStyle(.bordered)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Gifts")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
            .task { await load() }
        }
    }

    private func load() async {
        guard Account.shared.isSignedIn else { status = "Sign in under Settings to give and receive cards."; return }
        do {
            gifts = try await CollectorAPI.gifts()
            let ids = Set(gifts.flatMap { [$0.fromUser, $0.toUser] })
            let people = (try? await TradeAPI.traders(ids: Array(ids))) ?? []
            names = Dictionary(people.map { ($0.userId, $0.displayName) }, uniquingKeysWith: { a, _ in a })
            status = gifts.isEmpty ? "Nothing waiting. To give a card, open it, edit it, then Give to…" : nil
            await GiftCount.shared.refresh()
        } catch {
            status = "Couldn't load. Check your connection and try again."
        }
    }

    private func answer(_ g: Gift, _ a: String) {
        Task {
            do {
                try await CollectorAPI.answer(g.id, a)
                if a == "accepted" { await CollectionSync.shared.sync(context) }
                await load()
            } catch {
                status = TradeAPI.friendly(error)
            }
        }
    }
}

/// Your wishlist switch, and the lists other collectors have switched on.
@MainActor
struct WishlistsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var people: [WishPerson] = []
    @State private var picked = ""
    @State private var wishes: [Wish] = []
    @State private var cards: [String: CardSummary] = [:]
    @State private var shared = Watchlist.shared.settings["shareWishlist"] as? Bool ?? false
    @State private var message: String?

    var body: some View {
        NavigationStack {
            List {
                if !Account.shared.isSignedIn {
                    Text("Sign in under Settings to share wishlists.").foregroundStyle(.secondary)
                } else {
                    Section {
                        Toggle("Let other collectors see my watchlist", isOn: $shared)
                    } footer: {
                        Text("Never your target prices. When on, anyone signed in to Comps can see it. You need a collector profile for it to show.")
                    }
                    Section("Wishlists") {
                        if people.isEmpty {
                            Text("Nobody else is sharing a list yet.").foregroundStyle(.secondary)
                        } else {
                            Picker("Whose", selection: $picked) {
                                Text("Choose…").tag("")
                                ForEach(people) { Text($0.shown).tag($0.userId) }
                            }
                        }
                        ForEach(wishes) { w in
                            if let c = cards[w.cardId] {
                                LabeledContent {
                                    if !w.handled || w.mine {
                                        Button(w.mine ? "Handled ✓" : "I've got this") { mark(w) }.buttonStyle(.bordered)
                                    } else {
                                        Text("Already handled").font(.footnote)
                                    }
                                } label: {
                                    Text(c.name)
                                    Text("\(c.subtitle) · \(Fmt.money(c.price))")
                                }
                            }
                        }
                    }
                    if let message { Text(message).foregroundStyle(.secondary) }
                }
            }
            .navigationTitle("Wishlists")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
            .onChange(of: shared) { _, on in Watchlist.shared.setSetting("shareWishlist", on) }
            .task { people = (try? await CollectorAPI.wishPeople()) ?? [] }
            .task(id: picked) { await load() }
        }
    }

    private func load() async {
        wishes = []
        guard !picked.isEmpty else { return }
        do {
            let found = try await CollectorAPI.wishes(of: picked)
            await Catalog.shared.ensureLoaded()
            for w in found where cards[w.cardId] == nil { cards[w.cardId] = await Catalog.shared.card(id: w.cardId) }
            wishes = found
        } catch {
            message = "Couldn't load their list."
        }
    }

    private func mark(_ w: Wish) {
        Task {
            do {
                try await CollectorAPI.mark(w, of: picked, on: !w.mine)
                await load()
            } catch {
                message = TradeAPI.friendly(error)
            }
        }
    }
}
