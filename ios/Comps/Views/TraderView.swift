import SwiftUI
import SwiftData

/// One collector's page: what they have, what they want.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

struct TraderView: View {
    let trader: Trader
    let me: Trader?
    @State private var haves: [TradeCard] = []
    @State private var wants: [TradeCard] = []
    @State private var collection: [TradeCard] = []
    @State private var myWants: Set<String> = []
    @State private var myHaves: Set<String> = []
    @State private var tab = "have"
    @State private var picked: [TradeCard] = []
    @State private var composing = false

    private var isMe: Bool { me?.userId == trader.userId }
    private var shown: [TradeCard] { tab == "have" ? haves : tab == "want" ? wants : collection }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 14) {
                    TraderAvatar(trader: trader, size: 60)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(trader.displayName).font(.title2.bold())
                        Text("@\(trader.handle)\(trader.area.map { " · \($0)" } ?? "")").font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                if let bio = trader.bio, !bio.isEmpty { Text(bio).font(.subheadline) }
                Picker("Cards", selection: $tab) {
                    Text("For trade (\(haves.count))").tag("have")
                    Text("Wants (\(wants.count))").tag("want")
                    if trader.shareCollection { Text("Collection (\(collection.count))").tag("collection") }
                }
                .pickerStyle(.segmented)
                if !isMe {
                    Text(tab == "want" ? "Cards they're looking for. \"On your list\" means it's on your trade list." : "Tap the cards you'd like, then make an offer. You can also ask for any card, or offer cash.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if shown.isEmpty {
                    Text(tab == "want" ? "No wants listed." : "Nothing listed here. You can still make an offer and ask for any card.")
                        .foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.vertical, 30)
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 12)], spacing: 16) {
                    ForEach(shown, id: \.key) { c in
                        let isPicked = picked.contains { $0.same(c) }
                        Button {
                            guard tab != "want", !isMe else { return }
                            if isPicked { picked.removeAll { $0.same(c) } } else { var one = c; one.quantity = 1; picked.append(one) }
                        } label: {
                            TradeTile(card: c, picked: isPicked,
                                      badge: tab == "want" ? (myHaves.contains(c.cardId) ? "On your list" : nil) : (myWants.contains(c.cardId) ? "You want" : nil))
                        }
                        .buttonStyle(.plain)
                        .sensoryFeedback(.selection, trigger: isPicked)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 100)
        }
        .navigationTitle(trader.handle)
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            if !isMe, me != nil {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(picked.isEmpty ? "Pick cards, or start an offer" : "\(picked.count) card\(picked.count == 1 ? "" : "s") picked")
                            .font(.subheadline.weight(.semibold))
                        if !picked.isEmpty { Text(Fmt.money(TradeAPI.total(picked))).font(.caption).foregroundStyle(.secondary).monospacedDigit() }
                    }
                    Spacer()
                    Button("Make an offer") { composing = true }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.bar)
            }
        }
        .task { await load() }
        .sheet(isPresented: $composing) {
            OfferComposer(other: trader, initialGet: picked, theirCards: haves + collection) { picked = [] }
        }
    }

    private func load() async {
        if Screenshots.on {
            haves = await TradeAPI.withValues(TradeSample.mistyList)
            collection = await TradeAPI.withValues(TradeSample.mistyCollection)
            wants = [TradeSample.pikachu]
            myHaves = [TradeSample.pikachu.cardId]
            return
        }
        guard let list = try? await TradeAPI.list(of: trader.userId) else { return }
        haves = await TradeAPI.withValues(list.filter { $0.kind == "have" })
        wants = await TradeAPI.withValues(list.filter { $0.kind == "want" })
        if trader.shareCollection, let c = try? await TradeAPI.sharedCollection(of: trader.userId) { collection = await TradeAPI.withValues(c) }
        if let me, let mine = try? await TradeAPI.list(of: me.userId) {
            myWants = Set(mine.filter { $0.kind == "want" }.map(\.cardId))
            myHaves = Set(mine.filter { $0.kind == "have" }.map(\.cardId))
        }
    }
}

private struct TradeTile: View {
    let card: TradeCard
    var picked = false
    var badge: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            CardImage(url: card.imageURL, name: card.name, game: .pokemon, corner: 6)
                .aspectRatio(63 / 88, contentMode: .fit)
                .chineseBanner(card.language == "zh")
                .overlay {
                    RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(Color.accentColor, lineWidth: picked ? 3 : 0)
                }
                .overlay(alignment: .topTrailing) {
                    if picked {
                        Image(systemName: "checkmark.circle.fill").font(.title3).symbolRenderingMode(.palette)
                            .foregroundStyle(.white, Color.accentColor).padding(4)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    if let badge {
                        Text(badge).font(.caption2.weight(.bold)).foregroundStyle(.white)
                            .padding(.horizontal, 5).padding(.vertical, 2)
                            .background(Color.up, in: RoundedRectangle(cornerRadius: 5, style: .continuous)).padding(4)
                    }
                }
                .cardShadow(corner: 6)
                .scaleEffect(picked ? 0.96 : 1)
                .animation(.snappy, value: picked)
            Text(card.name).font(.caption.weight(.semibold)).lineLimit(2)
            HStack(spacing: 4) {
                if let v = card.value { Text(Fmt.money(v)).monospacedDigit() }
                // The app's one grade badge, which carries the grader's own colour. This was a hand
                // written red one: red means money going down everywhere else, and a PSA 10 is not
                // bad news (docs/design/system.md, Colour).
                if let g = card.grader { GradeBadge(grader: g, grade: card.grade ?? "") }
            }
            .font(.caption2).foregroundStyle(.secondary)
        }
    }
}
