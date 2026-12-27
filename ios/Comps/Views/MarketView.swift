import SwiftUI

/// Market: Deals and Stock under one tab (docs/design/navigation.md). The last pick is remembered.
///
/// One navigation stack for the whole tab, titled after the tab. Deals and Stock used to bring their
/// own stack and their own title, with the switch between them stranded in a strip above the
/// navigation bar — the one place in the app where a control sat outside the bar, and the reason the
/// page jumped when you switched: one title was inline and the other was large, so the bar changed
/// height under you. The switch now sits under the bar, in the same pinned controls band Deals
/// already uses for its own filters.
@MainActor
struct MarketView: View {
    enum Part: String, CaseIterable { case deals = "Deals", stock = "Stock" }
    @AppStorage("market.part") private var raw = Part.deals.rawValue
    @State private var path = NavigationPath()
    @State private var part: Part = {
        switch Screenshots.value("-tab") {
        case "stock": return .stock
        case "deals": return .deals
        default: return Part(rawValue: UserDefaults.standard.string(forKey: "market.part") ?? "") ?? .deals
        }
    }()

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                switch part {
                case .deals: DealsView()
                case .stock: StockView()
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) { switcher }
            .navigationTitle("Market")
            // Deals found the same thing: a large title collapsing under a controls band makes the
            // page jump and overlap as it scrolls.
            .navigationBarTitleDisplayMode(.inline)
            .topBarButtons()
        }
        .onChange(of: part) { _, new in raw = new.rawValue }
        .task {
            // Screenshot mode opens the first store's history the way taps would.
            guard Screenshots.flag("-storePage") else { return }
            await StockModel.shared.load()
            if let first = StockModel.shared.doc?.stores.first { path.append(first) }
        }
    }

    private var switcher: some View {
        Picker("Market", selection: $part) { ForEach(Part.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
            .pickerStyle(.segmented)
            .padding(.horizontal, 16).padding(.vertical, 8)
            .background(.bar)
    }
}
