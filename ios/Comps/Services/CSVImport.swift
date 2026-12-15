import Foundation

/// Reading a CSV from Comps, TCGplayer, Collectr or anything with card names (docs/design/csv.md).
/// Foundation only (tested in ios/test/csv). Prices from other apps are never read.
/// The rules match the website's importer (web/src/lib/csvImport.ts), so one file reads the same on both.
enum CSVImport {
    enum Format: String {
        case comps = "Comps file", tcgplayer = "TCGplayer file", collectr = "Collectr file", generic = "CSV file"
    }

    static let maxBytes = 5 * 1024 * 1024
    static let maxRows = 10_000

    enum Failure: String, Error {
        case unreadable = "We couldn't read this file. Save it as CSV (comma-separated) and try again."
        case tooBig = "This file is too big. Split it into files under 5 MB and 10,000 rows."
        case empty = "No cards found in this file."
        case noName = "We couldn't find card names in this file. It needs a column called Name or Card Name."
    }

    /// One row as read from the file.
    struct Row: Hashable {
        /// A few cells from the file, to show next to a row that needs a check.
        var line: String
        var name: String
        var set: String
        var number: String
        var printing: String
        var condition: String
        /// False when there was a condition column but this cell was blank or unknown (then NM, flagged).
        var conditionRead: Bool
        var grader: String?
        var grade: String?
        /// nil when the quantity couldn't be read (the row is skipped).
        var quantity: Int?
        var paid: Double?
        var date: Date?
        /// "en", "ja" or "zh"; nil for a language we don't support yet.
        var language: String?
        var myValue: Double?
        var notes: String?
        var id: String?
    }

    // Columns we read, per field, as CSV.headerKey()s. The first one present wins.
    private static let columns: [String: [String]] = [
        "name": ["name", "productname", "simplename", "cardname", "card"],
        "set": ["set", "setname"],
        "number": ["number", "cardnumber"],
        "printing": ["printing", "variance"],
        "condition": ["condition", "cardcondition"],
        "grader": ["grader"],
        "grade": ["grade"],
        "quantity": ["quantity", "totalquantity", "qty"],
        "paid": ["paideach", "averagecostpaid"],
        "date": ["dateadded"],
        "language": ["language"],
        "myValue": ["myvalue", "priceoverride"],
        "notes": ["notes"],
        "compsId": ["compsid"],
        "tcgId": ["productid", "tcgplayerid"],
    ]

    private static let languages = ["english": "en", "en": "en", "japanese": "ja", "ja": "ja", "jp": "ja", "chinese": "zh", "zh": "zh"]

    static func detect(_ header: [String]) -> Format? {
        let has = Set(header.map(CSV.headerKey))
        func any(_ ks: String...) -> Bool { ks.contains { has.contains($0) } }
        if has.contains("compsid") || (any("name") && any("set") && any("number") && any("printing")) { return .comps }
        if any("productid", "tcgplayerid") || (any("productname", "simplename") && any("setname", "set") && any("number", "cardnumber") && !has.contains("cardcondition")) { return .tcgplayer }
        if has.contains("portfolioname") || (any("productname") && any("cardnumber") && any("cardcondition")) { return .collectr }
        if any("name", "card", "cardname", "productname") { return .generic }
        return nil
    }

    /// The file's format and rows, or one of the spec's messages.
    static func read(_ text: String) -> Result<(format: Format, rows: [Row]), Failure> {
        if text.utf8.count > maxBytes { return .failure(.tooBig) }
        if text.contains("\u{0}") { return .failure(.unreadable) }
        let all = CSV.parse(text)
        guard let header = all.first else { return .failure(.unreadable) }
        guard let format = detect(header) else { return .failure(header.count > 1 ? .noName : .unreadable) }
        let body = all.dropFirst()
        if body.count > maxRows { return .failure(.tooBig) }
        if body.isEmpty { return .failure(.empty) }
        let keys = header.map(CSV.headerKey)
        var col: [String: Int] = [:]
        for (field, names) in columns { if let i = names.lazy.compactMap({ keys.firstIndex(of: $0) }).first { col[field] = i } }
        func get(_ r: [String], _ f: String) -> String {
            guard let i = col[f], i < r.count else { return "" }
            return CSV.text(r[i])
        }
        let rows: [Row] = body.compactMap { r in
            let cond = readCondition(get(r, "condition"))
            // Collectr puts "PSA 10" in Grade; Comps has Grader and Grade apart.
            let g: (grader: String?, grade: String?) = get(r, "grader").isEmpty
                ? readGrade(get(r, "grade"))
                : (get(r, "grader").uppercased(), get(r, "grade").isEmpty ? nil : get(r, "grade"))
            let tcg = get(r, "tcgId")
            let id = get(r, "compsId").isEmpty ? (tcg.isEmpty ? "" : "tcg:\(tcg)") : get(r, "compsId")
            let lang = get(r, "language").lowercased()
            let row = Row(
                line: r.filter { !$0.isEmpty }.prefix(4).joined(separator: " · "),
                name: get(r, "name"), set: get(r, "set"), number: get(r, "number"), printing: get(r, "printing"),
                condition: g.grader != nil ? "NM" : cond.condition,
                conditionRead: g.grader != nil || cond.read || col["condition"] == nil,
                grader: g.grader, grade: g.grader != nil ? g.grade : nil,
                quantity: col["quantity"] != nil ? readQuantity(get(r, "quantity")) : 1,
                paid: CSV.money(get(r, "paid")), date: day(get(r, "date")),
                language: lang.isEmpty ? "en" : languages[lang],
                myValue: CSV.money(get(r, "myValue")), notes: get(r, "notes").isEmpty ? nil : get(r, "notes"),
                id: id.isEmpty ? nil : id)
            return row.name.isEmpty && row.id == nil ? nil : row
        }
        return rows.isEmpty ? .failure(.empty) : .success((format, rows))
    }

    // MARK: Values

    private static let conditions: [([String], String)] = [
        (["near mint", "nearmint", "nm", "mint", "nm-m", "nmm"], "NM"),
        (["lightly played", "lightlyplayed", "lp", "excellent"], "LP"),
        (["moderately played", "moderatelyplayed", "mp", "good"], "MP"),
        (["heavily played", "heavilyplayed", "hp", "played"], "HP"),
        (["damaged", "dmg", "poor"], "DMG"),
    ]

    /// A condition name to ours; `read` is false when it was blank or unknown (then NM, and the row is flagged).
    static func readCondition(_ v: String) -> (condition: String, read: Bool) {
        let s = v.trimmingCharacters(in: .whitespaces).lowercased()
        for (names, c) in conditions where names.contains(s) { return (c, true) }
        return ("NM", false)
    }

    /// "PSA 10", "BGS 9.5", "CGC 9" → grader and grade. Anything else ("Ungraded", "Raw", blank) is raw.
    static func readGrade(_ v: String) -> (grader: String?, grade: String?) {
        guard let m = v.range(of: #"^\s*(PSA|BGS|CGC|SGC|TAG|ACE)\s*([0-9]+(\.[05])?)\s*$"#, options: [.regularExpression, .caseInsensitive]) else { return (nil, nil) }
        let s = String(v[m]).trimmingCharacters(in: .whitespaces)
        let grader = String(s.prefix { $0.isLetter }).uppercased()
        let grade = s.dropFirst(grader.count).trimmingCharacters(in: .whitespaces)
        return (grader, grade)
    }

    /// Whole numbers 1–999, else nil (the row is skipped: "Quantity not read").
    static func readQuantity(_ v: String) -> Int? {
        let s = v.trimmingCharacters(in: .whitespaces)
        guard (1...3).contains(s.count), s.allSatisfy(\.isASCII), s.allSatisfy(\.isNumber), let n = Int(s), (1...999).contains(n) else { return nil }
        return n
    }

    /// "2026-11-03" (or the start of an ISO date) → that day; anything else nil.
    static func day(_ v: String) -> Date? {
        guard v.range(of: #"^\d{4}-\d{2}-\d{2}"#, options: .regularExpression) != nil else { return nil }
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: String(v.prefix(10)))
    }

    // Our printing labels and TCGplayer's printing names, to our printing keys.
    private static let printingLabels = ["normal": "Normal", "holofoil": "Holo", "reverseHolofoil": "Reverse Holo", "1stEditionHolofoil": "1st Edition Holo",
                                         "1stEditionNormal": "1st Edition", "unlimitedHolofoil": "Unlimited Holo"]
    private static let tcgPrinting = ["normal": "normal", "holofoil": "holofoil", "reverseholofoil": "reverseHolofoil", "1steditionholofoil": "1stEditionHolofoil",
                                      "1steditionnormal": "1stEditionNormal", "1stedition": "1stEditionNormal", "unlimitedholofoil": "unlimitedHolofoil", "unlimited": "normal"]

    /// "Reverse Holo" / "Reverse Holofoil" → "reverseHolofoil"; unknown names are camel-cased like the server's keys.
    static func printingKey(_ label: String) -> String {
        let k = CSV.headerKey(label)
        for (key, l) in printingLabels where CSV.headerKey(l) == k || key.lowercased() == k { return key }
        if let t = tcgPrinting[k] { return t }
        let words = label.split { !$0.isLetter && !$0.isNumber }.map(String.init)
        let key = words.enumerated().map { i, w in i == 0 ? w.lowercased() : w.prefix(1).uppercased() + w.dropFirst().lowercased() }.joined()
        return key.isEmpty ? "normal" : key
    }
}
