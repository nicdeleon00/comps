import SwiftUI

/// Real prices by condition (LP, MP, HP, DMG) from the server. Anything that isn't a
/// positive number is skipped, so one odd value can't break the whole card page.
struct ConditionPrices: Decodable, Hashable {
    var values: [String: Double] = [:]

    init(_ values: [String: Double]) { self.values = values }

    private struct Key: CodingKey {
        var stringValue: String
        var intValue: Int? { nil }
        init?(stringValue: String) { self.stringValue = stringValue }
        init?(intValue: Int) { nil }
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Key.self)
        for k in c.allKeys {
            if let v = try? c.decode(Double.self, forKey: k), v.isFinite, v > 0 { values[k.stringValue.uppercased()] = v }
        }
    }
}

/// "Price by condition" on a card page (docs/design/conditions.md): Near Mint and the four
/// played conditions, always in the same order. Only real prices; a missing one says
/// "No price" and is never worked out from Near Mint.
struct ConditionPricesSection: View {
    /// The printing's raw market price, the same number as the big price at the top.
    let nearMint: Double?
    let cond: [String: Double]
    /// When the condition prices were fetched (ms since 1970), if the server says.
    var fetchedAt: Double? = nil

    @Environment(\.dynamicTypeSize) private var typeSize

    static let order: [(code: String, name: String)] = [
        ("NM", "Near Mint"), ("LP", "Lightly Played"), ("MP", "Moderately Played"), ("HP", "Heavily Played"), ("DMG", "Damaged"),
    ]

    /// Shown only when at least one played condition has a real price.
    static func hasPlayedPrices(_ cond: [String: Double]?) -> Bool {
        guard let cond else { return false }
        return order.dropFirst().contains { cond[$0.code] != nil }
    }

    private func price(_ code: String) -> Double? { code == "NM" ? nearMint : cond[code] }

    private var source: String {
        guard let fetchedAt, fetchedAt > 0 else { return "TCGplayer" }
        let date = Date(timeIntervalSince1970: fetchedAt / 1000)
        return "TCGplayer · \(date.formatted(.relative(presentation: .named)))"
    }

    var body: some View {
        let top = Self.order.compactMap { price($0.code) }.max() ?? 1
        let short = typeSize.isAccessibilitySize
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text("Price by condition").font(.title3.bold())
                Spacer(minLength: 8)
                Text(source).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.trailing)
            }
            // A grid, so the label column is as wide as its longest name ("Moderately Played")
            // and every bar starts at the same place. Fixed widths cut the names off.
            Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 10) {
                ForEach(Self.order, id: \.code) { row in
                    let value = price(row.code)
                    GridRow {
                        Text(short ? row.code : row.name)
                            .font(.subheadline).foregroundStyle(.secondary)
                            .lineLimit(1)
                            .fixedSize()
                            .accessibilityLabel(row.name)
                            .accessibilityValue(value.map { Fmt.money($0) } ?? "No price")
                        GeometryReader { geo in
                            if let value {
                                RoundedRectangle(cornerRadius: 4, style: .continuous)
                                    .fill(row.code == "NM" ? Color.secondary.opacity(0.5) : Color.accentColor.opacity(0.85))
                                    .frame(width: max(4, geo.size.width * value / top))
                                    .frame(maxHeight: .infinity, alignment: .center)
                            }
                        }
                        .frame(height: 12)
                        .accessibilityHidden(true)
                        Group {
                            if let value {
                                Text(Fmt.money(value)).font(.subheadline.weight(.semibold).monospacedDigit())
                            } else {
                                Text("No price").font(.subheadline).foregroundStyle(.tertiary)
                            }
                        }
                        .lineLimit(1)
                        .fixedSize()
                        .gridColumnAlignment(.trailing)
                        .accessibilityHidden(true)
                        Text(gap(row.code, value).map { Fmt.percent($0, digits: 0) } ?? "")
                            .font(.footnote).foregroundStyle(.secondary).monospacedDigit()
                            .fixedSize()
                            .gridColumnAlignment(.trailing)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
    }

    /// The gap to Near Mint (−22%), only when both prices are real. Empty on the Near Mint row.
    private func gap(_ code: String, _ value: Double?) -> Double? {
        guard code != "NM", let value, let nearMint, nearMint > 0 else { return nil }
        return (value - nearMint) / nearMint
    }
}
