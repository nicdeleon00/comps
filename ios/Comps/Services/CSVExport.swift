import SwiftUI
import UIKit

/// Exports the collection as a Comps CSV (docs/design/csv.md) and hands it to the share sheet.
@MainActor
enum CSVExport {
    static func row(_ h: Holding) -> CompsCSV.Row {
        let printing = h.variant.map(VariantName.label) ?? ""
        return CompsCSV.Row(
            name: h.name, set: h.setName, number: h.number,
            printing: printing.isEmpty ? "Standard" : printing,
            condition: h.isGraded ? "NM" : h.condition.uppercased(),
            grader: h.isGraded ? h.grader : nil, grade: h.isGraded ? h.grade : nil,
            quantity: h.quantity, paidEach: h.costBasis, added: h.acquiredAt ?? h.createdAt,
            // Japanese cards aren't marked on the holding itself yet, so only Chinese is told apart.
            language: h.isChinese ? "Chinese" : "English",
            myValue: h.customValue, notes: h.notes,
            // Today's market price, for reading in Excel. Never read back in.
            marketEach: h.customValue == nil && !h.isChinese ? h.unitValue : nil,
            id: h.cardID)
    }

    /// Writes the file to a temporary folder and returns its address, or nil if it couldn't be written.
    static func write(_ holdings: [Holding]) -> URL? {
        let list = holdings.filter { !$0.isTombstoned }
        guard !list.isEmpty else { return nil }
        let cards = list.reduce(0) { $0 + $1.quantity }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("export", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(CompsCSV.fileName(cards: cards))
        let text = CompsCSV.file(list.sorted { $0.createdAt < $1.createdAt }.map(row))
        do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { return nil }
        return url
    }
}

/// A file ready to share (Identifiable for `.sheet(item:)`).
struct SharedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

/// The system share sheet for a file: Save to Files, AirDrop, Mail and so on.
struct ActivitySheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
