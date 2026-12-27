import SwiftUI
import SwiftData

@main
struct CompsApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    /// True when the saved collection couldn't be opened (it stays on disk, untouched).
    static var storeProblem = false
    /// Why it couldn't be opened, shown so it can be fixed.
    static var storeError: String?
    /// How many cards were rescued from a file that wouldn't open.
    static var rescued: Int?

    let container: ModelContainer = {
        CrashLog.install()
        let schema = Schema([Holding.self, ValueSnapshot.self])
        let memory = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        // Screenshots run on sample cards in memory, never on a real collection.
        if Screenshots.on { return try! ModelContainer(for: schema, configurations: memory) }
        StoreRescue.backupOnce()
        do {
            // iCloud stays off: some ways of installing the app add iCloud to its signature, and
            // SwiftData then tries to sync the collection with iCloud, which it can't open.
            let saved = StoreRescue.isMoved
                ? ModelConfiguration(schema: schema, url: StoreRescue.currentURL, cloudKitDatabase: .none)
                : ModelConfiguration(schema: schema, isStoredInMemoryOnly: false, cloudKitDatabase: .none)
            return try ModelContainer(for: schema, configurations: saved)
        } catch {
            CompsApp.storeError = String(describing: error)
            // Read the cards straight out of a copy of the file into a fresh one (the file stays as it is).
            do {
                let r = try StoreRescue.recover(schema: schema)
                CompsApp.rescued = r.cards
                return r.container
            } catch {
                CompsApp.storeError = (CompsApp.storeError ?? "") + "\n\nRescue: \(error)"
            }
            // Don't brick the app, and don't touch the saved file: run in memory and say so.
            CompsApp.storeProblem = true
            return try! ModelContainer(for: schema, configurations: memory)
        }
    }()

    var body: some Scene {
        WindowGroup {
            RootView()
        }
        .modelContainer(container)
    }
}

@MainActor
struct RootView: View {
    enum AppTab: Hashable { case collection, sets, scan, market, collectors }

    @Environment(\.modelContext) private var context
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage(Pref.dataURL) private var dataURL = ""
    @State private var selection: AppTab = RootView.firstTab
    @State private var scanning = false
    @State private var storeProblem = CompsApp.storeProblem
    /// A shared collection opened from a link (or screenshot mode's "-shared").
    @State private var openShared: SharedLink? = Screenshots.flag("-shared") ? SharedLink(token: String(repeating: "ab", count: 16)) : nil
    @State private var rescued = CompsApp.rescued != nil
    @State private var crashed = CrashLog.last != nil
    /// Screenshot mode: a sample scan being checked (see -review).
    @State private var sampleScan: ScanItem?
    /// A site a comps://connect link asked to switch to, waiting for a yes.
    @State private var pendingSite: String?

    /// The Collection tab, unless screenshot mode asks for another one.
    private static var firstTab: AppTab {
        switch Screenshots.value("-tab") {
        case "deals", "stock": return .market
        case "trade", "collectors": return .collectors
        case "masterSets", "sets": return .sets
        default: return .collection
        }
    }

    var body: some View {
        TabView(selection: $selection) {
            CollectionView(onScan: { scanning = true })
                .tabItem { Label("Collection", systemImage: "square.stack.3d.up.fill") }
                .tag(AppTab.collection)
            MasterSetsView()
                .tabItem { Label("Sets", systemImage: "square.grid.2x2.fill") }
                .tag(AppTab.sets)
            Color.clear
                .tabItem { Label("Scan", systemImage: "viewfinder") }
                .tag(AppTab.scan)
            MarketView()
                .tabItem { Label("Market", systemImage: "chart.line.uptrend.xyaxis") }
                .tag(AppTab.market)
            TradeView()
                .tabItem { Label("Collectors", systemImage: "person.2.fill") }
                .badge(GiftCount.shared.waiting)
                .tag(AppTab.collectors)
        }
        .task(id: scenePhase) { if scenePhase == .active { await GiftCount.shared.refresh() } }
        .overlay { CelebrationOverlay() }
        .onChange(of: selection) { old, new in
            if new == .scan {
                scanning = true
                selection = old
            }
        }
        .fullScreenCover(isPresented: $scanning) {
            // Once the scanner has finished sliding away, not while it is still moving: letting the
            // phone turn again mid-animation re-laid out the screen behind it in plain view.
            Orientation.free()
            Task { await Portfolio.refreshPrices(context: context) }
        } content: {
            // The scanner covers the tabs, so it carries its own overlay.
            ScannerView().overlay { CelebrationOverlay() }
        }
        .onOpenURL { url in
            // comps://share/<code>: someone's shared collection (the website's "Open in the app").
            if url.scheme == "comps", url.host == "share", let token = ShareAPI.token(from: url.absoluteString) {
                openShared = SharedLink(token: token)
                return
            }
            // comps://connect?url=… from the website's Settings page QR code. Any web page or message
            // can open such a link, so ask first.
            if let pair = PairingScanner.parse(url.absoluteString), HostedData.normalize(pair.0) != nil {
                pendingSite = pair.0
            }
        }
        .alert("Switch to another Comps site?", isPresented: Binding(get: { pendingSite != nil }, set: { if !$0 { pendingSite = nil } })) {
            Button("Switch") {
                if let site = pendingSite {
                    dataURL = site
                    Task {
                        await Account.shared.loadConfig()
                        await Catalog.shared.ensureLoaded(force: true)
                        await Portfolio.refreshPrices(context: context)
                    }
                }
                pendingSite = nil
            }
            Button("Cancel", role: .cancel) { pendingSite = nil }
        } message: {
            Text("Prices and the card list would come from \(HostedData.normalize(pendingSite ?? "")?.host ?? "another site"). Only switch if you opened this link from your own Comps site. If it uses a different account server, you'll be signed out here. Your cards stay on this phone.")
        }
        .fullScreenCover(item: $openShared) { link in SharedCollectionView(token: link.token) }
        .alert("Couldn’t open your saved cards", isPresented: $storeProblem) {
            Button("Copy details") { UIPasteboard.general.string = CompsApp.storeError }
            Button("OK", role: .cancel) {}
        } message: {
            Text("They’re still saved on this phone, untouched. Don’t delete the app, and don’t scan until it’s fixed: send the details to get it fixed. Cards in your account are safe on the website.\n\n\(CompsApp.storeError.map { String($0.prefix(300)) } ?? "")")
        }
        .sheet(item: $sampleScan) { item in
            SingleResultSheet(item: item) { sampleScan = nil }
        }
        .alert("Comps closed unexpectedly last time", isPresented: $crashed) {
            Button("Copy details") { UIPasteboard.general.string = CrashLog.last }
            Button("OK", role: .cancel) {}
        } message: {
            Text("Your cards are fine. Tap Copy details and send it, so it can be fixed.")
        }
        .alert("Your cards are back", isPresented: $rescued) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("The saved collection wouldn’t open, so \(CompsApp.rescued ?? 0) cards were copied out of it into a fresh file. The original is kept as a backup. Signed in? Everything in your account loads too.")
        }
        .task {
            if Screenshots.on {
                await Screenshots.seed(context)
                if Screenshots.flag("-review") { sampleScan = await Screenshots.sampleScan() }
            }
            await Account.shared.loadConfig()
            await Catalog.shared.ensureLoaded()
            await Portfolio.migrateDefaultPrintings(context: context)
            await Portfolio.refreshPrices(context: context)
        }
        .task(id: scenePhase) {
            // Keep the collection in step with the account while the app is open.
            guard scenePhase == .active else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                guard !Task.isCancelled, scenePhase == .active else { return }
                await CollectionSync.shared.sync(context)
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await Portfolio.refreshPrices(context: context) } }
        }
        .onChange(of: scanning) { _, isScanning in
            // The camera reads an upright frame, so the scanner stays portrait; the rest turns
            // again once it has closed (see the cover's onDismiss above).
            if isScanning { Orientation.lockPortrait() }
        }
    }
}
