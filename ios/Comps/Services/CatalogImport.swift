import Foundation

/// A file row matched to a card (docs/design/csv.md, "Matching a row to a card").
struct ImportMatch: Identifiable, Hashable {
    enum Status { case ready, check, missing }
    let id = UUID()
    var row: CSVImport.Row
    var status: Status
    /// Why it needs a check or wasn't found, and notes like "Condition not read, set to NM".
    var reasons: [String]
    var card: CardSummary?
    var variant: String?
}

extension Catalog {
    /// Lookups built once per import (tens of thousands of cards).
    private struct ImportIndex {
        var byId: [String: Int] = [:]
        var bySetNum: [String: [Int]] = [:]
        var byNameNum: [String: [Int]] = [:]
        var byName: [String: [Int]] = [:]
    }

    /// Lower case, no accents, letters and digits only, single spaces.
    nonisolated static func importWords(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).lowercased()
            .split { !$0.isLetter && !$0.isNumber }.joined(separator: " ")
    }

    /// "125/197" → "125"; "025" → "25"; "SV049" → "SV49".
    nonisolated static func importNumber(_ s: String) -> String {
        numberKey(String(s.split(separator: "/").first ?? ""))
    }

    private static func fits(_ file: String, _ card: String) -> Bool {
        let a = importWords(file), b = importWords(card)
        return !a.isEmpty && (a == b || b.hasPrefix(a) || a.hasPrefix(b))
    }

    private func importIndex(japanese: Bool) -> ImportIndex {
        var ix = ImportIndex()
        for (i, c) in cards.enumerated() where c.japanese == japanese {
            ix.byId[c.id] = i
            let set = Self.importWords(sets[c.setId]?.name ?? "")
            let n = Self.importNumber(c.number)
            let name = Self.importWords(c.baseName)
            if !n.isEmpty {
                ix.bySetNum["\(set)|\(n)", default: []].append(i)
                ix.byNameNum["\(name)|\(n)", default: []].append(i)
            }
            ix.byName[name, default: []].append(i)
        }
        return ix
    }

    /// Matches every row: id, then set + number, name + number, name + set, then a unique name.
    /// Ids and set + number with a fitting name are Ready; anything looser needs a check.
    func importMatch(_ rows: [CSVImport.Row]) -> [ImportMatch] {
        let en = importIndex(japanese: false)
        let ja = rows.contains { $0.language == "ja" } ? importIndex(japanese: true) : nil
        return rows.map { match($0, en: en, ja: ja) }
    }

    private func match(_ row: CSVImport.Row, en: ImportIndex, ja: ImportIndex?) -> ImportMatch {
        func miss(_ why: String) -> ImportMatch { ImportMatch(row: row, status: .missing, reasons: [why]) }
        guard let lang = row.language else { return miss("Language not supported yet") }
        guard row.quantity != nil else { return miss("Quantity not read") }
        guard let ix = lang == "ja" ? ja : en else { return miss("Language not supported yet") }

        var reasons: [String] = []
        var found: Int?
        var sure = false
        // 1. Ids: only well-formed ones that are in our catalog. Made-up ids go on to the next steps.
        if let id = row.id, id.range(of: #"^tcg:[0-9]{1,12}$"#, options: .regularExpression) != nil, let i = ix.byId[id] {
            found = i; sure = true
        }
        let n = Self.importNumber(row.number)
        let set = Self.importWords(row.set)
        let name = Self.importWords(Self.baseName(row.name))
        // 2. Set + number.
        if found == nil, !set.isEmpty, !n.isEmpty {
            let hits = ix.bySetNum["\(set)|\(n)"] ?? []
            found = hits.first { Self.fits(row.name, cards[$0].baseName) } ?? (hits.count == 1 ? hits[0] : nil)
            if let f = found {
                sure = row.name.isEmpty || Self.fits(row.name, cards[f].baseName)
                if !sure { reasons.append("The name doesn't match the card at that number") }
            }
        }
        // 3. Name + number.
        if found == nil, !name.isEmpty, !n.isEmpty, let hits = ix.byNameNum["\(name)|\(n)"], !hits.isEmpty {
            found = hits.first { !set.isEmpty && Self.importWords(sets[cards[$0].setId]?.name ?? "").contains(set) } ?? hits[0]
            reasons.append("Matched by name and number")
        }
        // 4. Name + set.
        if found == nil, !name.isEmpty, !set.isEmpty {
            let hits = (ix.byName[name] ?? []).filter { Self.importWords(sets[cards[$0].setId]?.name ?? "") == set }
            if hits.count == 1 { found = hits[0]; reasons.append("Matched by name and set") }
        }
        // 5. Name alone, only when exactly one card has it.
        if found == nil, !name.isEmpty, let hits = ix.byName[name], hits.count == 1 {
            found = hits[0]; reasons.append("Matched by name only")
        }
        guard let f = found else { return miss(n.isEmpty ? "No card with that name" : "No card with that name and number") }

        // The file's printing when the card has it, else its regular printing (flagged).
        let have = cards[f].prices.map(\.variant)
        let regular = have.first { !$0.lowercased().hasPrefix("1stedition") } ?? have.first
        var variant = regular
        if !row.printing.isEmpty {
            let want = CSVImport.printingKey(row.printing)
            if have.contains(want) { variant = want } else { reasons.append("No \(row.printing) printing, used the regular one") }
        }
        if !row.conditionRead { reasons.append("Condition not read, set to NM") }
        return ImportMatch(row: row, status: sure ? .ready : .check, reasons: reasons, card: summary(cards[f], variant: variant), variant: variant)
    }
}
