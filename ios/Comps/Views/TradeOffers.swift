import SwiftUI
import SwiftData

/// Offers you have sent and been sent, and the talk around them.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

/// Used from another file in the Trade set, so not private.
struct OffersSection: View {
    let me: Trader
    let offers: [TradeOffer]
    @State private var box = "received"
    @State private var people: [String: Trader] = [:]
    @State private var open: TradeOffer?

    var body: some View {
        let shown = offers.filter { o in
            box == "past" ? o.status != .open : o.status == .open && (box == "received" ? o.toUser == me.userId : o.fromUser == me.userId)
        }
        Section {
            Picker("Offers", selection: $box) {
                Text("Received").tag("received")
                Text("Sent").tag("sent")
                Text("Past").tag("past")
            }
            .pickerStyle(.segmented)
        }
        .task(id: offers.map(\.id).joined()) { await loadPeople() }
        .sheet(item: $open) { o in OfferDetail(offer: o, me: me, other: people[o.view(for: me.userId).other]) }

        Section {
            if shown.isEmpty {
                Text(box == "received" ? "No offers waiting. Offers other traders send you show up here." : box == "sent" ? "No offers out. Open a trader, pick cards and make an offer." : "Accepted, declined and cancelled offers show up here.")
                    .foregroundStyle(.secondary)
            }
            ForEach(shown) { o in
                let v = o.view(for: me.userId)
                Button { open = o } label: {
                    HStack(spacing: 12) {
                        TraderAvatar(trader: people[v.other])
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 6) {
                                Text(people[v.other]?.displayName ?? "Trader").font(.headline)
                                StatusPill(offer: o, me: me.userId)
                            }
                            Text("\(o.parentId != nil ? "Counteroffer · " : "")You give \(v.youGive.count) · get \(v.youGet.count)\(v.cashOut != 0 ? " · \(v.cashOut > 0 ? "+" : "−")\(Fmt.money(abs(v.cashOut))) cash" : "")")
                                .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            Text(Date(timeIntervalSince1970: o.updatedAt / 1000).formatted(.relative(presentation: .named)))
                                .font(.caption2).foregroundStyle(.tertiary)
                        }
                        Spacer(minLength: 4)
                        let worth = TradeAPI.total(v.youGet) + max(0, -v.cashOut)
                        if worth > 0 {
                            VStack(alignment: .trailing, spacing: 1) {
                                Text(Fmt.money(worth)).font(.subheadline.weight(.semibold)).monospacedDigit()
                                Text("you get").font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func loadPeople() async {
        if Screenshots.on { people = Dictionary(TradeSample.traders.map { ($0.userId, $0) }, uniquingKeysWith: { a, _ in a }); return }
        let ids = Set(offers.flatMap { [$0.fromUser, $0.toUser] })
        if let ts = try? await TradeAPI.traders(ids: Array(ids)) { people = Dictionary(ts.map { ($0.userId, $0) }, uniquingKeysWith: { a, _ in a }) }
    }
}

private struct StatusPill: View {
    let offer: TradeOffer
    let me: String
    var body: some View {
        let color: Color = switch offer.status {
        case .open: .accentColor
        case .accepted: .up
        case .declined: .down
        default: .secondary
        }
        Text(offer.statusLabel(for: me))
            .font(.caption2.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(color.opacity(0.14), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
    }
}

struct OfferDetail: View {
    let offer: TradeOffer
    let me: Trader
    let other: Trader?
    @Environment(\.dismiss) private var dismiss
    @State private var youGive: [TradeCard] = []
    @State private var youGet: [TradeCard] = []
    @State private var status: TradeOffer.Status
    @State private var messages: [TradeMessage] = []
    @State private var text = ""
    @State private var busy = false
    @State private var countering = false
    @State private var error: String?
    @State private var confirm: String?

    init(offer: TradeOffer, me: Trader, other: Trader?) {
        self.offer = offer
        self.me = me
        self.other = other
        _status = State(initialValue: offer.status)
    }

    var body: some View {
        let v = offer.view(for: me.userId)
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 12) {
                        TraderAvatar(trader: other, size: 44)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(other?.displayName ?? "Trader").font(.headline)
                            Text("\(offer.parentId != nil ? "Counteroffer · " : "")sent \(Date(timeIntervalSince1970: offer.createdAt / 1000).formatted(.relative(presentation: .named)))")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        StatusPill(offer: TradeOffer(id: offer.id, fromUser: offer.fromUser, toUser: offer.toUser, parentId: offer.parentId, status: status, give: [], get: [], cash: 0, message: nil, createdAt: 0, updatedAt: 0), me: me.userId)
                    }
                }
                Section {
                    ForEach(youGive, id: \.key) { TradeCardRow(card: $0) }
                    if v.cashOut > 0 { CashRow(amount: v.cashOut) }
                    if youGive.isEmpty && v.cashOut <= 0 { Text("Nothing").foregroundStyle(.secondary) }
                } header: { SideHeader(title: "You give", total: TradeAPI.total(youGive) + max(0, v.cashOut)) }
                Section {
                    ForEach(youGet, id: \.key) { TradeCardRow(card: $0) }
                    if v.cashOut < 0 { CashRow(amount: -v.cashOut) }
                    if youGet.isEmpty && v.cashOut >= 0 { Text("Nothing").foregroundStyle(.secondary) }
                } header: { SideHeader(title: "You get", total: TradeAPI.total(youGet) + max(0, -v.cashOut)) }
                Section {
                    TradeBalance(give: TradeAPI.total(youGive) + max(0, v.cashOut), get: TradeAPI.total(youGet) + max(0, -v.cashOut))
                } footer: {
                    if status == .accepted {
                        Text("Deal agreed. Use the messages to set up the swap. Nothing was moved in either collection: add or remove the cards yourselves once you've traded.")
                    }
                }

                Section("Messages") {
                    if let m = offer.message { Bubble(mine: v.sent, text: m, at: offer.createdAt) }
                    ForEach(messages) { m in Bubble(mine: m.fromUser == me.userId, text: m.body, at: m.createdAt) }
                    if messages.isEmpty && offer.message == nil { Text("No messages yet.").foregroundStyle(.secondary) }
                    HStack {
                        TextField("Message \(other?.displayName ?? "them")", text: $text, axis: .vertical).lineLimit(1...4)
                        Button { Task { await say() } } label: { Image(systemName: "arrow.up.circle.fill").font(.title2) }
                            .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                .listRowSeparator(.hidden)

                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange) }
                }
            }
            .navigationTitle(v.sent ? "Your offer" : "Offer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                if status == .open {
                    ToolbarItemGroup(placement: .bottomBar) {
                        if v.sent {
                            Button("Cancel offer", role: .destructive) { confirm = "cancel" }.disabled(busy)
                        } else {
                            Button("Decline", role: .destructive) { confirm = "decline" }.disabled(busy)
                            Spacer()
                            Button("Counter") { countering = true }.disabled(busy || other == nil)
                            Spacer()
                            Button("Accept") { Task { await act("accept") } }.bold().disabled(busy)
                        }
                    }
                }
            }
            .confirmationDialog(confirm == "cancel" ? "Cancel this offer?" : "Decline this offer?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }), titleVisibility: .visible) {
                Button(confirm == "cancel" ? "Cancel offer" : "Decline", role: .destructive) { if let c = confirm { Task { await act(c) } } }
            }
            .sheet(isPresented: $countering) {
                if let other {
                    OfferComposer(other: other, initialGive: v.youGive, initialGet: v.youGet, initialCash: v.cashOut, counterOf: offer.id) { dismiss() }
                }
            }
            .task {
                youGive = await TradeAPI.withValues(v.youGive.map { var c = $0; c.value = nil; return c })
                youGet = await TradeAPI.withValues(v.youGet.map { var c = $0; c.value = nil; return c })
                await loadMessages()
            }
        }
    }

    private func loadMessages() async {
        if Screenshots.on { messages = TradeSample.messages; return }
        if let m = try? await TradeAPI.messages(offer.id) { messages = m }
    }

    private func say() async {
        let body = text
        text = ""
        do { try await TradeAPI.say(offer.id, body); await loadMessages() } catch { text = body; self.error = TradeAPI.friendly(error) }
    }

    private func act(_ action: String) async {
        busy = true
        defer { busy = false }
        do {
            try await TradeAPI.respond(offer.id, action)
            status = action == "accept" ? .accepted : action == "decline" ? .declined : .cancelled
        } catch {
            self.error = TradeAPI.friendly(error)
        }
    }
}

private struct CashRow: View {
    let amount: Double
    var body: some View {
        HStack(spacing: 12) {
            Text("$").font(.headline).foregroundStyle(Color.up).frame(width: 42, height: 42)
                .background(Color.up.opacity(0.14), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            Text("Cash").font(.subheadline.weight(.semibold))
            Spacer()
            Text(Fmt.money(amount)).font(.subheadline.weight(.semibold)).monospacedDigit()
        }
    }
}

private struct Bubble: View {
    let mine: Bool
    let text: String
    let at: Double
    var body: some View {
        HStack {
            if mine { Spacer(minLength: 40) }
            VStack(alignment: mine ? .trailing : .leading, spacing: 2) {
                Text(text).font(.subheadline)
                Text(Date(timeIntervalSince1970: at / 1000).formatted(date: .abbreviated, time: .shortened)).font(.caption2).opacity(0.7)
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .foregroundStyle(mine ? Color.white : Color.primary)
            .background(mine ? Color.accentColor : Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            if !mine { Spacer(minLength: 40) }
        }
    }
}
