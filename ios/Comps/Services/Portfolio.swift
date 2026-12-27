import Foundation
import SwiftData

/// Pricing and history snapshots for the collection. Prices come from the
/// on-phone catalog, so this is instant and works offline.
@MainActor
enum Portfolio {
    static func activeHoldings(_ context: ModelContext) -> [Holding] {
        let descriptor = FetchDescriptor<Holding>(predicate: #Predicate { $0.isTombstoned == false })
        return (try? context.fetch(descriptor)) ?? []
    }

    private static var refreshing: Task<Void, Never>?
    private static var repricing: Task<Void, Never>?

    /// Syncs with the website (when set up), then reprices everything. Calls that come in
    /// while one is running wait for it instead of starting another.
    static func refreshPrices(context: ModelContext) async {
        if let running = refreshing { return await running.value }
        let task = Task { @MainActor in
            await CollectionSync.shared.sync(context, reprice: false)
            await Watchlist.shared.sync()
            await reprice(context: context)
        }
        refreshing = task
        await task.value
        refreshing = nil
    }

    static func reprice(context: ModelContext) async {
        if let running = repricing { return await running.value }
        let task = Task { @MainActor in await repriceNow(context: context) }
        repricing = task
        await task.value
        repricing = nil
    }

    /// Only what actually changed is written: a card whose price is the same isn't touched,
    /// so the lists showing it don't redraw (writing every card made scrolling stutter).
    private static func repriceNow(context: ModelContext) async {
        await Catalog.shared.ensureLoaded()
        let holdings = activeHoldings(context)
        guard !holdings.isEmpty else { return }
        let queries = holdings.map { Catalog.PriceQuery(id: $0.cardID, variant: $0.variant, grader: $0.grader, grade: $0.grade, condition: $0.condition) }
        let answers = await Catalog.shared.prices(queries)
        func set<T: Equatable>(_ h: Holding, _ path: ReferenceWritableKeyPath<Holding, T>, _ value: T) -> Bool {
            guard h[keyPath: path] != value else { return false }
            h[keyPath: path] = value
            return true
        }
        var changed = 0
        for (h, a) in zip(holdings, answers) where !h.isDeleted {
            var c = false
            if h.customValue != nil || h.isChinese { c = set(h, \.unitValue, Holding.value(market: nil, language: h.language, custom: h.customValue)) || c }
            guard let a else { if c { changed += 1 }; continue }
            if h.customValue == nil && !h.isChinese, let v = a.value { c = set(h, \.unitValue, v) || c }
            c = set(h, \.rawPrice, a.raw ?? h.rawPrice) || c
            c = set(h, \.change7d, a.change7d) || c
            c = set(h, \.priceBasis, a.basis) || c
            // A box that lost its market price shows none, rather than yesterday's as today's.
            if a.basis == SealedProduct.printing && a.value == nil && h.customValue == nil {
                c = set(h, \.unitValue, nil) || c
            }
            if h.variant == nil, a.variant != nil { c = set(h, \.variant, a.variant) || c }
            if c || h.priceUpdatedAt == nil {
                h.priceUpdatedAt = .now
                changed += 1
            }
        }
        if changed > 0 { try? context.save() }
        snapshot(context: context)
    }

    /// One-time fix: early builds defaulted scanned cards to their priciest printing
    /// (usually reverse holo). Cards that still carry that automatic pick and were
    /// never edited move to the regular printing.
    static func migrateDefaultPrintings(context: ModelContext) async {
        let key = "migrated.regularPrinting.v1"
        guard !UserDefaults.standard.bool(forKey: key) else { return }
        await Catalog.shared.ensureLoaded()
        guard await Catalog.shared.isLoaded else { return } // try again next launch
        var changed = false
        for h in activeHoldings(context) {
            guard let current = h.variant, abs(h.updatedAt.timeIntervalSince(h.createdAt)) < 2 else { continue }
            let options = await Catalog.shared.variants(id: h.cardID)
            guard let regular = options.first?.variant, regular != current,
                  let priciest = options.max(by: { ($0.price ?? 0) < ($1.price ?? 0) })?.variant, priciest == current else { continue }
            h.variant = regular
            h.unitValue = nil
            h.touch()
            changed = true
        }
        if changed { try? context.save() }
        UserDefaults.standard.set(true, forKey: key)
    }

    static func snapshot(context: ModelContext) {
        let holdings = activeHoldings(context)
        let value = holdings.reduce(0) { $0 + ($1.totalValue ?? 0) }
        let cost = holdings.reduce(0) { $0 + ($1.totalCost ?? 0) }
        let today = Fmt.day()
        let descriptor = FetchDescriptor<ValueSnapshot>(predicate: #Predicate { $0.day == today })
        if let existing = try? context.fetch(descriptor).first {
            // Unchanged: nothing written, so the chart doesn't redraw.
            guard abs(existing.value - value) > 0.004 || abs(existing.cost - cost) > 0.004 else { return }
            existing.value = value
            existing.cost = cost
        } else {
            context.insert(ValueSnapshot(day: today, value: value, cost: cost))
        }
        try? context.save()
    }

    static func remove(_ h: Holding, context: ModelContext) {
        remove([h], context: context)
    }

    static func remove(_ list: [Holding], context: ModelContext) {
        for h in list {
            if CollectionSync.shared.isConnected {
                // Kept as a deletion so it also disappears from the website.
                h.isTombstoned = true
                h.touch()
            } else {
                context.delete(h)
            }
        }
        try? context.save()
        snapshot(context: context)
        CollectionSync.shared.syncSoon(context)
    }
}
