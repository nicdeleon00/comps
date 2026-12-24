import SwiftUI
import SwiftData

/// Trading with other collectors: the same as the website's Trade section.
@MainActor
struct TradeView: View {
    enum Tab: String, CaseIterable { case traders = "People", list = "My list", offers = "Offers" }

    @State private var account = Account.shared
    @State private var profile: Trader?
    @State private var loaded = false
    @State private var error: String?
    @State private var tab: Tab = Screenshots.value("-trade").flatMap(Tab.init(rawValue:)) ?? .traders
    @State private var offers: [TradeOffer] = []
    @State private var signingIn = false
    @State private var editingProfile = false
    @State private var browsing = Screenshots.flag("-collectors")

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("Collectors")
                .topBarButtons()
                .toolbar {
                    ToolbarItemGroup(placement: .topBarLeading) {
                        if let profile {
                            Button { editingProfile = true } label: { TraderAvatar(trader: profile, size: 28) }
                                .accessibilityLabel("Your trading profile")
                        }
                        Button { browsing = true } label: { Image(systemName: "person.2") }
                            .accessibilityLabel("Collectors")
                    }
                }
                .navigationDestination(for: Trader.self) { TraderView(trader: $0, me: profile) }
        }
        .task(id: account.userID) { await load() }
        .onReceive(NotificationCenter.default.publisher(for: .tradeChanged)) { _ in Task { await load() } }
        .sheet(isPresented: $signingIn) { NavigationStack { SignInView() } }
        .fullScreenCover(isPresented: $browsing) { CollectorsView() }
        .sheet(isPresented: $editingProfile) { if let profile { NavigationStack { ProfileForm(existing: profile) } } }
    }

    private var waiting: Int { offers.filter { $0.status == .open && $0.toUser == profile?.userId }.count }

    @ViewBuilder private var content: some View {
        if !account.isEnabled && !Screenshots.on {
            ContentUnavailableView("Trading needs accounts", systemImage: "arrow.left.arrow.right", description: Text("Accounts aren't available yet. Check back soon."))
        } else if !account.isSignedIn && !Screenshots.on {
            ContentUnavailableView {
                Label("Sign in to trade", systemImage: "arrow.left.arrow.right")
            } description: {
                Text("Trading uses your account, the same one as the website. Your collection stays private unless you choose to share it.")
            } actions: {
                Button("Sign in") { signingIn = true }.buttonStyle(.borderedProminent)
                Button("Browse collectors") { browsing = true }
            }
        } else if !loaded {
            ProgressView()
        } else if let error, profile == nil {
            ContentUnavailableView("Couldn't load trading", systemImage: "wifi.slash", description: Text(error))
        } else if let profile {
            List {
                Section {
                    Picker("Trade", selection: $tab) {
                        ForEach(Tab.allCases, id: \.self) { t in
                            Text(t == .offers && waiting > 0 ? "Offers (\(waiting))" : t.rawValue).tag(t)
                        }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
                switch tab {
                case .traders: TradersSection(me: profile)
                case .list: MyListSection(me: profile)
                case .offers: OffersSection(me: profile, offers: offers)
                }
            }
            .refreshable { await load() }
        } else {
            ProfileForm(existing: nil)
        }
    }

    private func load() async {
        if Screenshots.on {
            profile = TradeSample.me
            offers = TradeSample.offers
            loaded = true
            return
        }
        guard account.isSignedIn else { loaded = true; return }
        do {
            profile = try await TradeAPI.myProfile()
            offers = profile == nil ? [] : (try await TradeAPI.offers())
            error = nil
        } catch {
            self.error = TradeAPI.friendly(error)
        }
        loaded = true
    }
}

// MARK: Profile

struct ProfileForm: View {
    let existing: Trader?
    @Environment(\.dismiss) private var dismiss
    @State private var handle: String
    @State private var name: String
    @State private var area: String
    @State private var bio: String
    @State private var share: Bool
    @State private var busy = false
    @State private var error: String?

    init(existing: Trader?) {
        self.existing = existing
        let fallback = (Account.shared.email ?? "").split(separator: "@").first.map { String($0).lowercased().filter { $0.isLetter || $0.isNumber || $0 == "_" } } ?? ""
        _handle = State(initialValue: existing?.handle ?? String(fallback.prefix(20)))
        _name = State(initialValue: existing?.name ?? "")
        _area = State(initialValue: existing?.area ?? "")
        _bio = State(initialValue: existing?.bio ?? "")
        _share = State(initialValue: existing?.shareCollection ?? false)
    }

    private var valid: Bool { handle.range(of: "^[a-z0-9_]{3,20}$", options: .regularExpression) != nil }

    var body: some View {
        Form {
            Section {
                HStack(spacing: 2) {
                    Text("@").foregroundStyle(.secondary)
                    TextField("username", text: $handle)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onChange(of: handle) { _, v in
                            let cleaned = String(v.lowercased().filter { $0.isLetter && $0.isASCII || $0.isNumber || $0 == "_" }.prefix(20))
                            if cleaned != v { handle = cleaned }
                        }
                }
                TextField("Name (optional)", text: $name)
                TextField("Area, e.g. Springfield (optional)", text: $area)
                TextField("About you (optional)", text: $bio, axis: .vertical).lineLimit(2...4)
            } header: {
                Text(existing == nil ? "Pick a username other collectors will see" : "What other collectors see")
            } footer: {
                Text("Usernames are 3–20 lowercase letters, numbers or _. A city is enough for the area, so people nearby can meet up.")
            }
            Section {
                Toggle("Share my collection", isOn: $share)
            } footer: {
                Text("Other traders can see the cards in your collection (never what you paid or your notes) and ask for any of them in an offer.")
            }
            if let error {
                Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange) }
            }
            if existing == nil {
                Section {
                    Button { Task { await save() } } label: {
                        HStack { Spacer(); if busy { ProgressView() } else { Text("Start trading").bold() }; Spacer() }
                    }
                    .disabled(!valid || busy)
                }
            }
        }
        .navigationTitle(existing == nil ? "Start trading" : "Your profile")
        .toolbar {
            if existing != nil {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { Task { await save() } }.disabled(!valid || busy) }
            }
        }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        do {
            try await TradeAPI.saveProfile(handle: handle, name: name, area: area, bio: bio, share: share, existing: existing != nil)
            if existing != nil { dismiss() }
        } catch {
            self.error = TradeAPI.friendly(error)
        }
    }
}

struct TraderAvatar: View {
    let trader: Trader?
    var size: CGFloat = 40

    var body: some View {
        let seed = (trader?.handle ?? "?").unicodeScalars.reduce(7) { ($0 * 31 + Int($1.value)) % 360 }
        let hue = Double(seed) / 360
        Circle()
            .fill(LinearGradient(colors: [Color(hue: hue, saturation: 0.6, brightness: 0.85), Color(hue: (hue + 0.11).truncatingRemainder(dividingBy: 1), saturation: 0.7, brightness: 0.65)],
                                 startPoint: .topLeading, endPoint: .bottomTrailing))
            .frame(width: size, height: size)
            .overlay(Text(String((trader?.name?.isEmpty == false ? trader?.name : trader?.handle)?.prefix(1) ?? "?").uppercased())
                .font(.system(size: size * 0.42, weight: .bold)).foregroundStyle(.white))
            .accessibilityHidden(true)
    }
}
