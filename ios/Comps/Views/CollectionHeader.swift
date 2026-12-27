import SwiftUI
import SwiftData

/// The band above the collection: what it is worth, and how it is laid out.
///
/// Split out of CollectionView.swift, which had grown to 600 lines. Unchanged otherwise.

/// Used from CollectionView.swift, so not private.
struct CollectionHeader: View {
    let holdings: [Holding]
    let snapshots: [ValueSnapshot]
    /// Set when a binder is selected: the label and chart note change (there's no past history per binder).
    var binderName: String? = nil
    /// Opens "What you paid".
    var onAddPaid: () -> Void = {}
    @State private var range: ChartRange = ChartRange.remembered("collection")
    @State private var selected: ChartPoint?
    /// The big value grows with the text size setting instead of staying at 42 pt.
    @ScaledMetric(relativeTo: .largeTitle) private var valueSize: CGFloat = 42

    struct Totals {
        var value = 0.0, cost = 0.0, costedValue = 0.0, week = 0.0
        var cards = 0, graded = 0
        /// Copies with both a price paid and a value: the ones profit covers (docs/design/profit.md).
        var covered = 0
        /// Played copies valued at Near Mint because their condition has no price yet.
        var nearMintPlayed = 0

        init(_ holdings: [Holding]) {
            for h in holdings {
                let v = h.totalValue
                value += v ?? 0
                cards += h.quantity
                if h.isGraded { graded += h.quantity }
                if NearMintFallback.applies(h) { nearMintPlayed += h.quantity }
                // Profit only counts copies with a price paid and a value. A missing price paid is never filled in.
                if let c = h.totalCost, let v { cost += c; costedValue += v; covered += h.quantity }
                if let v, let c = h.change7d { week += v - v / (1 + c) }
            }
        }
    }

    var body: some View {
        let t = Totals(holdings)
        let all = snapshots.map { ChartPoint(date: $0.date, value: $0.value) }.sorted { $0.date < $1.date }
        let shown = selected
        VStack(alignment: .leading, spacing: 6) {
            Text(shown.map { $0.date.formatted(date: .abbreviated, time: .omitted) } ?? (binderName.map { "\($0) value" } ?? "Collection value"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Text(Fmt.money(shown?.value ?? t.value))
                // The same face as the card page's hero price. It used to be the rounded one, which
                // made the two biggest numbers in the app look like they came from different apps.
                // Lining digits, as every other price in the app has, so the figure doesn't shuffle
                // sideways each time it reprices.
                .font(.system(size: valueSize, weight: .bold).monospacedDigit())
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .contentTransition(.numericText(value: shown?.value ?? t.value))
                .animation(.snappy, value: shown?.value ?? t.value)
            AdaptiveStack(spacing: 8) {
                if t.week != 0 {
                    HStack(spacing: 8) {
                        Text(Fmt.signedMoney(t.week))
                            .font(.footnote.weight(.semibold).monospacedDigit())
                            .lineLimit(1).minimumScaleFactor(0.6)
                            .foregroundStyle(t.week >= 0 ? Color.up : Color.down)
                        Text("this week").font(.footnote).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            profit(t)
            // "28 cards · 18 unique · 2 graded" in place of three tiles. The VStack already puts 6 pt
            // between its children, so this makes the 12 pt the audit asks for under the gain line.
            counts(t).padding(.top, 6)
            if t.nearMintPlayed > 0 {
                Text(t.nearMintPlayed == 1
                     ? "1 played card is valued at Near Mint. There's no price for its condition yet."
                     : "\(t.nearMintPlayed) played cards are valued at Near Mint. There's no price for their condition yet.")
                    .font(.footnote).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // 120 pt, down from the 200 pt default: the cards are what the tab is opened for, and
            // they started below the fold (docs/design/audit-ios-collection.md §1). This is a chart
            // inside a card rather than the subject of the page, which is the 120 pt case in
            // docs/design/charts.md, and the same height the website's header chart uses — charts
            // match across the two. The range picker stays under it. With the VStack's 6 pt, the
            // 2 pt here is the 8 pt the audit asks for.
            PriceChart(points: all, kind: "collection", what: "Collection value", height: 120, selected: $selected, range: $range)
                .padding(.top, 2)
        }
    }

    /// "28 cards · 18 unique · 2 graded", with the graded part left out when there is none.
    ///
    /// This was three `StatTile`s — 78 pt of panels to carry three numbers that fit on one line, and
    /// the main reason the first card sat off the bottom of the screen. At the accessibility sizes
    /// the line wraps rather than needing a stack of its own.
    private func counts(_ t: Totals) -> some View {
        let parts = [
            "\(t.cards.formatted()) card\(t.cards == 1 ? "" : "s")",
            "\(holdings.count.formatted()) unique",
            t.graded > 0 ? "\(t.graded.formatted()) graded" : nil,
        ].compactMap { $0 }
        return Text(parts.joined(separator: " · "))
            .font(.footnote).foregroundStyle(.secondary).monospacedDigit()
            .fixedSize(horizontal: false, vertical: true)
            // VoiceOver reads "·" as a pause and nothing else, so it gets the same words with commas.
            .accessibilityLabel(parts.joined(separator: ", "))
    }

    /// "+$2,376 profit (+35%) on $6,735 paid", then "Based on 18 of 28 cards. Add what you paid →".
    @ViewBuilder private func profit(_ t: Totals) -> some View {
        if t.cards > 0 {
            if t.cost > 0 {
                let p = t.costedValue - t.cost
                ViewThatFits(in: .horizontal) {
                    profitLine(p, t.cost)
                    VStack(alignment: .leading, spacing: 2) { profitLine(p, t.cost) }
                }
                .accessibilityElement(children: .combine)
            }
            if t.covered < t.cards {
                Button(action: onAddPaid) {
                    Text(t.cost > 0 ? "Based on \(t.covered.formatted()) of \(t.cards.formatted()) cards. **Add what you paid →**"
                                    : "**Add what you paid to see your profit →**")
                        .font(.footnote).foregroundStyle(.secondary)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(minHeight: 30, alignment: .leading)
                }
                .buttonStyle(.plain)
                .tint(.accentColor)
            }
        }
    }

    @ViewBuilder private func profitLine(_ p: Double, _ paid: Double) -> some View {
        HStack(spacing: 5) {
            Text("\(Fmt.signedMoney(p)) \(p >= 0 ? "profit" : "loss") (\(Fmt.percent(p / paid)))")
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(p >= 0 ? Color.up : Color.down)
                .lineLimit(1)
            Text("on \(Fmt.money(paid)) paid").font(.footnote).foregroundStyle(.secondary).lineLimit(1)
        }
    }
}

/// A played raw copy valued at the Near Mint price because its own condition has no real
/// price yet (repricing records the price it used in `priceBasis`: "raw" is Near Mint).
