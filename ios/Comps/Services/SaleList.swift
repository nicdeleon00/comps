import Foundation

/// A list to paste into a post when selling (the same wording as the website's "Copy sale list").
enum SaleList {
    private static func money(_ v: Double) -> String { v.formatted(.currency(code: "USD")) }

    @MainActor static func text(_ holdings: [Holding]) -> String {
        let sorted = holdings.sorted { ($0.unitValue ?? -1) > ($1.unitValue ?? -1) }
        var lines = sorted.map { h -> String in
            let condition = h.condition.uppercased()
            var what = [h.name, [h.setName, h.number.map { "#\($0)" }].compactMap { $0 }.joined(separator: " ")]
            if h.variant == "sealed" {
                what.append("Sealed")
            } else {
                what.append(VariantName.label(h.variant ?? ""))
                what.append(h.grader.map { "\($0) \(h.grade ?? "")" } ?? condition)
            }
            if h.isChinese { what.append("Chinese") }
            let nearMintOnly = h.variant != "sealed" && h.grader == nil && condition != "NM" && h.priceBasis == "raw" && h.customValue == nil
            let price = h.unitValue.map { money($0) + (h.quantity > 1 ? " each" : "") + (nearMintOnly ? " (Near Mint price)" : "") } ?? "no market price"
            return (h.quantity > 1 ? "\(h.quantity)× " : "") + what.filter { !$0.isEmpty }.joined(separator: " · ") + " — " + price
        }
        let unpriced = sorted.filter { $0.unitValue == nil }.count
        let total = sorted.reduce(0) { $0 + ($1.totalValue ?? 0) }
        lines.append("")
        lines.append("Market total: \(money(total))" + (unpriced > 0 ? " (\(unpriced) without a price not counted)" : ""))
        return lines.joined(separator: "\n")
    }
}
