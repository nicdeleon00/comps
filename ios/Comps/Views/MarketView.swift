import SwiftUI

/// Market: Deals and Stock under one tab (docs/design/navigation.md). The last pick is remembered.
struct MarketView: View {
    enum Part: String, CaseIterable { case deals = "Deals", stock = "Stock" }
    @AppStorage("market.part") private var raw = Part.deals.rawValue
    @State private var part: Part = {
        switch Screenshots.value("-tab") {
        case "stock": return .stock
        case "deals": return .deals
        default: return Part(rawValue: UserDefaults.standard.string(forKey: "market.part") ?? "") ?? .deals
        }
    }()

    var body: some View {
        VStack(spacing: 0) {
            Picker("Market", selection: $part) { ForEach(Part.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .onChange(of: part) { _, new in raw = new.rawValue }
            switch part {
            case .deals: DealsView()
            case .stock: StockView()
            }
        }
    }
}
