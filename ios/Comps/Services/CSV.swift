import Foundation

/// Reading and writing CSV files (RFC 4180), and the "Comps CSV" layout from docs/design/csv.md.
/// Foundation only, so it can be tested on its own (ios/test/csv, the "iOS CSV test" workflow).
enum CSV {
    // MARK: Writing

    /// A cell that's safe to open in Excel or Google Sheets: text starting with = + - @ tab or
    /// return gets a leading ' (shown as text, never run as a formula), then quotes are doubled
    /// and the cell is quoted if it has a comma, quote or line break.
    static func cell(_ value: String) -> String {
        var s = value
        if let first = s.unicodeScalars.first, "=+-@\t\r".unicodeScalars.contains(first) { s = "'" + s }
        // Scalars, not Characters: "\r\n" is one Character and would match neither "\r" nor "\n".
        guard s.unicodeScalars.contains(where: { $0 == "," || $0 == "\"" || $0 == "\n" || $0 == "\r" }) else { return s }
        return "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }

    static func line(_ cells: [String]) -> String { cells.map(cell).joined(separator: ",") }

    /// A whole file: UTF-8 byte order mark (so Excel reads accents right), header, rows, CRLF line ends.
    static func file(header: [String], rows: [[String]]) -> String {
        "\u{FEFF}" + ([line(header)] + rows.map(line)).joined(separator: "\r\n") + "\r\n"
    }

    // MARK: Reading

    /// Splits CSV text into rows of cells. Handles quoted cells with commas, doubled quotes and line
    /// breaks, CRLF or LF line ends, and a leading byte order mark. Blank lines are dropped.
    static func parse(_ text: String) -> [[String]] {
        var rows: [[String]] = []
        var row: [String] = []
        var cell = ""
        var quoted = false
        var chars = Array(text.unicodeScalars)
        if chars.first == "\u{FEFF}" { chars.removeFirst() }
        var i = 0
        func endCell() { row.append(cell); cell = "" }
        func endRow() {
            endCell()
            if !(row.count == 1 && row[0].isEmpty) { rows.append(row) }
            row = []
        }
        while i < chars.count {
            let c = chars[i]
            if quoted {
                if c == "\"" {
                    if i + 1 < chars.count, chars[i + 1] == "\"" { cell.unicodeScalars.append("\""); i += 1 } else { quoted = false }
                } else {
                    cell.unicodeScalars.append(c)
                }
            } else {
                switch c {
                case "\"": if cell.isEmpty { quoted = true } else { cell.unicodeScalars.append(c) }
                case ",": endCell()
                case "\r":
                    endRow()
                    if i + 1 < chars.count, chars[i + 1] == "\n" { i += 1 }
                case "\n": endRow()
                default: cell.unicodeScalars.append(c)
                }
            }
            i += 1
        }
        if !cell.isEmpty || !row.isEmpty { endRow() }
        return rows
    }

    /// Undoes `cell`'s formula guard: one leading ' before = + - @ tab or return is removed, so a
    /// Comps CSV round trip gives back the same text.
    static func text(_ value: String) -> String {
        let s = value.trimmingCharacters(in: .whitespaces)
        guard s.hasPrefix("'"), let next = s.unicodeScalars.dropFirst().first, "=+-@\t\r".unicodeScalars.contains(next) else { return s }
        return String(s.dropFirst())
    }

    /// A money cell: $, commas and spaces are ignored. Anything that isn't a number is nil, never 0.
    static func money(_ value: String) -> Double? {
        let s = text(value).replacingOccurrences(of: "$", with: "").replacingOccurrences(of: ",", with: "").replacingOccurrences(of: " ", with: "")
        guard !s.isEmpty, let d = Double(s), d.isFinite, d >= 0 else { return nil }
        return d
    }

    /// How a header is compared: lower case, letters and digits only ("Paid each" == "paid_each").
    static func headerKey(_ h: String) -> String {
        String(h.lowercased().unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) })
    }

    /// Plain numbers for the file: no currency sign, no grouping, up to 2 decimals.
    static func number(_ value: Double?) -> String {
        guard let value, value.isFinite else { return "" }
        let s = String(format: "%.2f", value)
        return s.hasSuffix(".00") ? String(s.dropLast(3)) : s
    }
}

/// The "Comps CSV" columns, in order (docs/design/csv.md).
enum CompsCSV {
    static let header = ["Name", "Set", "Number", "Printing", "Condition", "Grader", "Grade", "Quantity", "Paid each",
                         "Date added", "Language", "My value", "Notes", "Market value each", "Market value total", "Comps ID"]

    /// One holding line, already in plain values.
    struct Row {
        var name: String
        var set: String?
        var number: String?
        var printing: String
        var condition: String
        var grader: String?
        var grade: String?
        var quantity: Int
        var paidEach: Double?
        var added: Date?
        var language: String
        var myValue: Double?
        var notes: String?
        var marketEach: Double?
        var id: String

        var cells: [String] {
            [name, set ?? "", number ?? "", printing, condition, grader ?? "", grade ?? "", String(quantity), CSV.number(paidEach),
             added.map(CompsCSV.day) ?? "", language, CSV.number(myValue), notes ?? "", CSV.number(marketEach),
             CSV.number(marketEach.map { $0 * Double(quantity) }), id]
        }
    }

    static func file(_ rows: [Row]) -> String { CSV.file(header: header, rows: rows.map(\.cells)) }

    /// `comps-collection-2026-12-15-412-cards.csv`; the count is cards (quantity), not lines.
    static func fileName(cards: Int, on date: Date = .now) -> String {
        "comps-collection-\(day(date))-\(cards)-card\(cards == 1 ? "" : "s").csv"
    }

    static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
}
