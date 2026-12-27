import SwiftUI
import SwiftData

/// One card in the collection, as a row and as a tile.
///
/// Split out of CollectionView.swift, which had grown to 600 lines. Unchanged otherwise.

enum NearMintFallback {
    static func applies(_ h: Holding) -> Bool {
        !h.isGraded && h.condition.uppercased() != "NM" && h.customValue == nil && !h.isChinese
            && h.unitValue != nil && h.priceBasis == "raw"
    }
}

struct HoldingRow: View {
    let holding: Holding
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // At the accessibility text sizes the value moves under the name, so neither gets cut off.
        let big = typeSize.isAccessibilitySize
        HStack(alignment: big ? .top : .center, spacing: 12) {
            CardImage(url: URL(string: holding.imageURL ?? ""), name: holding.name, game: holding.gameKind)
                .frame(width: 44)
                .chineseBanner(holding.isChinese)
                .accessibilityHidden(true)
            AdaptiveStack(spacing: 8) {
                details
                if !big { Spacer(minLength: 8) }
                price(alignment: big ? .leading : .trailing)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Text(Jumbo.name(holding.name, setName: holding.setName)).font(.body.weight(.semibold)).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                if Jumbo.isJumbo(setName: holding.setName) { JumboLabel() }
                if holding.isChinese { ChineseLabel() }
                if holding.quantity > 1 {
                    Text("×\(holding.quantity)").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                }
            }
            Text(holding.subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
            GradeBadge(grader: holding.grader, grade: holding.grade, condition: holding.condition, sealed: holding.isSealed)
        }
    }

    private func price(alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 3) {
            Text(Fmt.money(holding.totalValue))
                .font(.body.weight(.semibold).monospacedDigit())
                .contentTransition(.numericText(value: holding.totalValue ?? 0))
            if let gain = holding.gain {
                Text(Fmt.signedMoney(gain)).font(.caption.weight(.semibold).monospacedDigit()).foregroundStyle(gain >= 0 ? Color.up : Color.down)
                if let paid = holding.totalCost {
                    Text("paid \(Fmt.money(paid))").font(.caption2).foregroundStyle(.secondary).monospacedDigit()
                }
            } else {
                DeltaLabel(value: holding.change7d)
            }
            if NearMintFallback.applies(holding) {
                Text("NM price").font(.caption2).foregroundStyle(.secondary)
                    .accessibilityLabel("Valued at the Near Mint price")
            }
        }
    }
}

/// A card in the collection grid: the art, how many, and what it's worth.
struct HoldingTile: View {
    let holding: Holding

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            CardImage(url: URL(string: holding.imageURL ?? ""), name: holding.name, game: holding.gameKind, corner: 5)
                .accessibilityHidden(true)
                .chineseBanner(holding.isChinese)
                .jumboTag(Jumbo.isJumbo(setName: holding.setName))
                .cardShadow(corner: 5)
                .overlay(alignment: .topTrailing) {
                    if holding.quantity > 1 {
                        Text("×\(holding.quantity)")
                            .font(.caption2.weight(.heavy)).monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 6).padding(.vertical, 3)
                            .background(.black.opacity(0.65), in: Capsule())
                            .padding(5)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    if holding.isGraded { GradeBadge(grader: holding.grader, grade: holding.grade).background(.background, in: RoundedRectangle(cornerRadius: 5)).padding(5) }
                }
            Text(Jumbo.name(holding.name, setName: holding.setName)).font(.caption.weight(.semibold)).lineLimit(2)
                .accessibilityLabel(Jumbo.isJumbo(setName: holding.setName) ? "\(Jumbo.name(holding.name, setName: holding.setName)), Jumbo card" : holding.name)
            HStack(spacing: 4) {
                Text(Fmt.money(holding.totalValue)).font(.caption.weight(.bold)).monospacedDigit()
                Spacer(minLength: 2)
                DeltaLabel(value: holding.change7d).font(.caption2)
            }
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
