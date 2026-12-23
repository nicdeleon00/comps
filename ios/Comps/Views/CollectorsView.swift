import SwiftUI

/// Everyone who chose to list their collection: search by name, open one to look through it.
/// Signed in only, the same as the website's Collectors page: a share link someone sent you still
/// opens without an account.
struct CollectorsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var account = Account.shared
    @State private var query = ""
    @State private var list: [Collector] = []
    @State private var loaded = false
    @State private var more = false
    @State private var loadingMore = false
    @State private var error: String?
    @State private var opening: SharedLink?
    @State private var listing = false

    private static let page = 30

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("Collectors")
                .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Name, @handle or area")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                    if account.isSignedIn || Screenshots.on {
                        ToolbarItem(placement: .primaryAction) { Button("List me") { listing = true } }
                    }
                }
                .task(id: query) {
                    guard account.isSignedIn || Screenshots.on else { return }
                    if !query.isEmpty { try? await Task.sleep(for: .milliseconds(250)) }
                    guard !Task.isCancelled else { return }
                    await load()
                }
                .refreshable { await load() }
                .fullScreenCover(item: $opening) { link in SharedCollectionView(token: link.token) }
                .sheet(isPresented: $listing, onDismiss: { Task { await load() } }) { ShareSheetView() }
        }
    }

    @ViewBuilder private var content: some View {
        if !account.isSignedIn && !Screenshots.on {
            ContentUnavailableView {
                Label("Sign in to look through collectors", systemImage: "person.2")
            } description: {
                Text("Who collects what stays between collectors. If someone sent you their share link, it opens without signing in.")
            }
        } else if !loaded {
            ProgressView()
        } else if let error, list.isEmpty {
            ContentUnavailableView(error, systemImage: "person.2.slash", description: Text("Pull down to try again."))
        } else if list.isEmpty {
            ContentUnavailableView {
                Label(query.isEmpty ? "Nobody's listed yet" : "Nobody by that name", systemImage: "person.2")
            } description: {
                Text(query.isEmpty ? "Be the first: make your share link and turn on Show me in Collectors." : "Try their @handle, or ask them to send you their link.")
            } actions: {
                if query.isEmpty && account.isSignedIn { Button("List my collection") { listing = true }.buttonStyle(.borderedProminent) }
            }
        } else {
            List {
                Section {
                    ForEach(list) { c in
                        Button { opening = SharedLink(token: c.token) } label: { CollectorRow(collector: c) }
                            .buttonStyle(.plain)
                            .onAppear { if c.id == list.last?.id && more { Task { await loadMore() } } }
                    }
                    if loadingMore { HStack { Spacer(); ProgressView(); Spacer() } }
                } footer: {
                    Text("Everyone here chose to be listed. Tap one to look through their cards.")
                }
            }
            .listStyle(.insetGrouped)
        }
    }

    private func load() async {
        if Screenshots.on {
            list = Screenshots.sampleCollectors().filter { query.isEmpty || $0.displayName.localizedCaseInsensitiveContains(query) }
            loaded = true
            return
        }
        do {
            let rows = try await ShareAPI.collectors(query, offset: 0, limit: Self.page)
            list = rows
            more = rows.count == Self.page
            error = nil
        } catch {
            let raw = error.localizedDescription
            self.error = raw.range(of: "function|schema cache|does not exist", options: [.regularExpression, .caseInsensitive]) != nil
                ? "Collectors isn't available yet" : "Couldn't load collectors"
            list = []
        }
        loaded = true
    }

    private func loadMore() async {
        guard !loadingMore else { return }
        loadingMore = true
        defer { loadingMore = false }
        guard let rows = try? await ShareAPI.collectors(query, offset: list.count, limit: Self.page) else { return }
        let have = Set(list.map(\.id))
        list += rows.filter { !have.contains($0.id) }
        more = rows.count == Self.page
    }
}

/// A collector: a fan of a few of their cards, who they are, and how many cards.
struct CollectorRow: View {
    let collector: Collector

    var body: some View {
        HStack(spacing: 14) {
            fan.frame(width: 84, height: 70)
            VStack(alignment: .leading, spacing: 3) {
                Text(collector.displayName).font(.body.weight(.semibold)).lineLimit(1)
                let line = [collector.title != nil ? collector.handle.map { "@\($0)" } : nil, collector.area].compactMap { $0 }.joined(separator: " · ")
                if !line.isEmpty { Text(line).font(.footnote).foregroundStyle(.secondary).lineLimit(1) }
                HStack(spacing: 8) {
                    Text("\(collector.cards.formatted()) card\(collector.cards == 1 ? "" : "s")")
                    if collector.graded > 0 { Text("\(collector.graded.formatted()) graded") }
                    if collector.trader { Text("Trades").foregroundStyle(Color.up).fontWeight(.semibold) }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var fan: some View {
        let urls = Array(collector.previewURLs.prefix(3))
        if urls.isEmpty {
            Circle()
                .fill(LinearGradient(colors: [.accentColor, .purple], startPoint: .topLeading, endPoint: .bottomTrailing))
                .frame(width: 52, height: 52)
                .overlay(Text(String(collector.displayName.drop { $0 == "@" }.prefix(1)).uppercased()).font(.title3.bold()).foregroundStyle(.white))
        } else {
            ZStack {
                ForEach(Array(urls.enumerated()), id: \.offset) { i, url in
                    let mid = Double(urls.count - 1) / 2
                    CardImage(url: url, name: collector.displayName, game: .pokemon, corner: 3)
                        .frame(width: 44)
                        .cardShadow(corner: 3)
                        .rotationEffect(.degrees((Double(i) - mid) * 8), anchor: .bottom)
                        .offset(x: (Double(i) - mid) * 16)
                }
            }
        }
    }
}
