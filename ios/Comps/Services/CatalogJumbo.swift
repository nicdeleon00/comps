import Foundation

extension Catalog {
    /// The same card in the other size (docs/design/jumbo.md, "Card page"): for a regular card, its
    /// Jumbo version (the newest when there are several); for a Jumbo card, the regular card with
    /// the same base name and number. nil when there's none.
    func otherSize(of id: String) -> CardSummary? {
        guard let me = cards.first(where: { $0.id == id }) else { return nil }
        // Which sets are Jumbo sets: worked out once per call, not once per card.
        let jumboSets = Set(sets.filter { Jumbo.isJumbo(setName: $0.value.name) }.keys)
        guard !jumboSets.isEmpty else { return nil }
        let isJumbo = jumboSets.contains(me.setId)
        func name(_ c: CatalogCard) -> String { Similarity.normalize(Self.baseName(Jumbo.name(c.name, setName: sets[c.setId]?.name))) }
        func number(_ c: CatalogCard) -> String { Self.numberKey(String(c.number.split(separator: "/").first ?? "")) }
        let myName = name(me), myNumber = number(me)
        guard !myName.isEmpty else { return nil }
        let hits = cards.filter { c in
            c.japanese == me.japanese && jumboSets.contains(c.setId) != isJumbo
                && (myNumber.isEmpty || number(c) == myNumber) && name(c) == myName
        }
        let best = isJumbo
            // The regular card: the original set before reprint products.
            ? hits.min { (sets[$0.setId]?.alt == true ? 1 : 0, $0.productId) < (sets[$1.setId]?.alt == true ? 1 : 0, $1.productId) }
            // The Jumbo version: the newest.
            : hits.max { (sets[$0.setId]?.released ?? "", $0.productId) < (sets[$1.setId]?.released ?? "", $1.productId) }
        return best.map { summary($0) }
    }
}
