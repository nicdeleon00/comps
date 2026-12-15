// Tests ios/Comps/Services/CSV.swift on its own (see .github/workflows/ios-csv-test.yml).
import Foundation

func fail(_ m: String) -> Never { print("FAIL: \(m)"); exit(1) }
func check(_ ok: Bool, _ m: String) { if !ok { fail(m) }; print("ok - \(m)") }

// Formula guard and quoting (docs/design/csv.md, "Safe cells").
let link = "=HYPERLINK(\"http://x\",\"y\")"
check(CSV.cell(link) == "\"'=HYPERLINK(\"\"http://x\"\",\"\"y\"\")\"", "a formula is written as text, quoted")
check(CSV.cell("+1") == "'+1" && CSV.cell("-x") == "'-x" && CSV.cell("@a") == "'@a", "+ - @ get a leading '")
check(CSV.cell("\tx") == "'\tx", "a tab gets a leading '")
check(CSV.cell("Charizard ex") == "Charizard ex", "plain text is left alone")
check(CSV.cell("a,b") == "\"a,b\"" && CSV.cell("say \"hi\"") == "\"say \"\"hi\"\"\"", "commas and quotes are quoted")
check(CSV.cell("two\nlines") == "\"two\nlines\"", "line breaks are quoted")
let crlf = "a\r\n=1+1"
check(CSV.cell(crlf) == "\"a\r\n=1+1\"", "a CRLF inside a value is quoted (it's one Character in Swift)")
let crlfRows = CSV.parse(CSV.file(header: ["Notes"], rows: [[crlf]]))
check(crlfRows.count == 2 && crlfRows[1] == [crlf], "a CRLF note reads back as one row with the same text")

// Reading.
let rows = CSV.parse("\u{FEFF}Name,Notes\r\n\"Flabébé, \"\"blue\"\"\",\"line one\nline two\"\r\n\r\nPikachu,\n")
check(rows.count == 3, "header and two rows, blank line dropped (got \(rows.count))")
check(rows[0] == ["Name", "Notes"], "byte order mark is stripped from the first header")
check(rows[1] == ["Flabébé, \"blue\"", "line one\nline two"], "quoted commas, doubled quotes and line breaks")
check(rows[2] == ["Pikachu", ""], "an empty last cell is kept")
check(CSV.parse("a,b\nc,d").count == 2, "LF line ends and no final line end")

// Round trip, including the formula note from the spec.
let notes = [link, "-5 off", "@league", "plain", "comma, and \"quote\"", "é accents ✓"]
let file = CSV.file(header: ["Notes"], rows: notes.map { [$0] })
check(file.hasPrefix("\u{FEFF}"), "the file starts with a byte order mark")
let back = CSV.parse(file).dropFirst().map { CSV.text($0[0]) }
check(Array(back) == notes, "every note comes back exactly after a round trip")
check(CSV.text("'=1") == "=1" && CSV.text("'hello") == "'hello", "only the guard ' is removed")

// Money: never 0 from junk, never negative.
check(CSV.money("$1,234.50") == 1234.5, "money strips $ and commas")
check(CSV.money("") == nil && CSV.money("n/a") == nil && CSV.money("-3") == nil, "junk and negatives are empty, not 0")
check(CSV.number(41.5) == "41.50" && CSV.number(60) == "60" && CSV.number(nil) == "", "plain numbers")
check(CSV.headerKey("Paid each") == "paideach" && CSV.headerKey("Product_ID") == "productid", "header keys")

// The Comps CSV layout.
check(CompsCSV.header.count == 16 && CompsCSV.header.first == "Name" && CompsCSV.header.last == "Comps ID", "16 columns in order")
let row = CompsCSV.Row(name: "Charizard ex", set: "Obsidian Flames", number: "125", printing: "Holo", condition: "LP",
                       grader: nil, grade: nil, quantity: 2, paidEach: 41.5, added: nil, language: "English",
                       myValue: nil, notes: link, marketEach: 38.2, id: "tcg:512345")
let cells = row.cells
check(cells.count == CompsCSV.header.count, "a row has one cell per column")
check(cells[7] == "2" && cells[8] == "41.50" && cells[13] == "38.20" && cells[14] == "76.40", "quantity, paid and market values")
let parsed = CSV.parse(CompsCSV.file([row]))
check(parsed.count == 2 && CSV.text(parsed[1][12]) == link, "a whole Comps CSV reads back with the note intact")
check(CompsCSV.fileName(cards: 412, on: Date(timeIntervalSince1970: 1_765_800_000)).hasSuffix("-412-cards.csv"), "file name counts cards")
check(CompsCSV.fileName(cards: 1).hasSuffix("-1-card.csv"), "one card")
// Reading other files (CSVImport). Headers follow the spec's table; see the fixtures folder.
func readOK(_ text: String) -> (CSVImport.Format, [CSVImport.Row]) {
    switch CSVImport.read(text) {
    case .success(let r): return (r.format, r.rows)
    case .failure(let e): fail("read failed: \(e.rawValue)")
    }
}
func failure(_ text: String) -> CSVImport.Failure? {
    if case .failure(let e) = CSVImport.read(text) { return e }
    return nil
}
let fixtures = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("fixtures")
func fixture(_ name: String) -> String {
    guard let s = try? String(contentsOf: fixtures.appendingPathComponent(name), encoding: .utf8) else { fail("missing fixture \(name)") }
    return s
}

// A Comps CSV round trip: what we write reads back the same.
let ours = CompsCSV.file([row])
let (f1, r1) = readOK(ours)
check(f1 == .comps && r1.count == 1, "our own file is a Comps file")
check(r1[0].name == "Charizard ex" && r1[0].set == "Obsidian Flames" && r1[0].number == "125" && r1[0].condition == "LP"
      && r1[0].quantity == 2 && r1[0].paid == 41.5 && r1[0].id == "tcg:512345" && r1[0].notes == link && r1[0].language == "en",
      "every field reads back, the formula note exactly")
check(r1[0].myValue == nil, "market prices are never read as your value")

let (f2, r2) = readOK(fixture("tcgplayer.csv"))
check(f2 == .tcgplayer, "a TCGplayer file is recognised")
check(r2.count == 3 && r2[0].id == "tcg:512345" && r2[0].quantity == 2 && r2[0].condition == "LP" && r2[0].printing == "Holofoil",
      "TCGplayer: product id, quantity, condition, printing")
check(r2[1].language == "ja" && r2[2].language == nil, "Japanese is read; other languages are flagged")
check(r2.allSatisfy { $0.paid == nil && $0.myValue == nil }, "TCGplayer market prices are ignored")

let (f3, r3) = readOK(fixture("collectr.csv"))
check(f3 == .collectr, "a Collectr file is recognised")
check(r3[0].grader == "PSA" && r3[0].grade == "10" && r3[0].condition == "NM", "Collectr: PSA 10 in Grade")
check(r3[0].paid == 120 && r3[0].myValue == 150 && r3[0].printing == "Reverse Holofoil", "Collectr: cost paid, price override, variance")
check(r3[1].grader == nil && r3[1].condition == "MP" && r3[1].quantity == 3, "Collectr: raw, Moderately Played, quantity")
check(r3[2].quantity == nil, "a quantity that isn't 1-999 isn't read")
check(r3[1].date != nil, "Collectr: date added")

let (f4, r4) = readOK("Card Name,Qty,Condition\nPikachu,1,Mint\nEevee,1,Weird\n")
check(f4 == .generic && r4.count == 2 && r4[0].condition == "NM" && r4[0].conditionRead, "a plain list with a name column")
check(!r4[1].conditionRead && r4[1].condition == "NM", "an unknown condition is NM and flagged")

check(failure("") == .unreadable, "an empty file can't be read")
check(failure("Price,Qty\n1,2\n") == .noName, "no name column: the spec's message")
check(failure("Name,Set\n") == .empty, "header only: no cards found")
check(failure(String(repeating: "x", count: CSVImport.maxBytes + 1)) == .tooBig, "over 5 MB is too big")
check(CSVImport.Failure.tooBig.rawValue == "This file is too big. Split it into files under 5 MB and 10,000 rows.", "exact wording")

check(CSVImport.printingKey("Reverse Holofoil") == "reverseHolofoil" && CSVImport.printingKey("Reverse Holo") == "reverseHolofoil", "printing names")
check(CSVImport.printingKey("1st Edition Holofoil") == "1stEditionHolofoil" && CSVImport.printingKey("Holo") == "holofoil", "more printing names")
check(CSVImport.readCondition("Lightly Played").condition == "LP" && CSVImport.readCondition("Poor").condition == "DMG", "condition names")
check(CSVImport.readGrade("BGS 9.5").grader == "BGS" && CSVImport.readGrade("BGS 9.5").grade == "9.5" && CSVImport.readGrade("Ungraded").grader == nil, "grades")
check(CSVImport.readQuantity("0") == nil && CSVImport.readQuantity("1000") == nil && CSVImport.readQuantity("2.5") == nil, "bad quantities")
print("All CSV tests passed")
