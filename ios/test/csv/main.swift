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
print("All CSV tests passed")
