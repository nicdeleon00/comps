import SwiftUI

/// Settings → Price alerts (docs/design/wishlist.md): where watchlist alerts go. Alerts are sent
/// through ntfy (free): you install the ntfy app and subscribe to your own topic. The topic is
/// stored in the synced settings, so the website and the alert check use the same one.
@MainActor
struct PriceAlertsSection: View {
    @State private var topic = ""
    @State private var on = true
    @State private var testing = false
    @State private var message: String?

    private var list: Watchlist { Watchlist.shared }
    private var valid: Bool { Self.isValid(topic) }

    /// 8–64 letters, digits, - or _ (the alert check uses the same rule).
    static func isValid(_ t: String) -> Bool { t.range(of: #"^[A-Za-z0-9_-]{8,64}$"#, options: .regularExpression) != nil }

    /// "comps-" and 16 random lowercase letters and digits.
    static func makeTopic() -> String {
        let chars = Array("abcdefghijklmnopqrstuvwxyz0123456789")
        var rng = SystemRandomNumberGenerator()
        return "comps-" + String((0..<16).map { _ in chars[Int.random(in: 0..<chars.count, using: &rng)] })
    }

    var body: some View {
        Section {
            if !Account.shared.isSignedIn {
                Text("Sign in to get price alerts.").foregroundStyle(.secondary)
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    Text("1. Install the free ntfy app on your phone.")
                    Text("2. Tap +, and subscribe to your alert topic below.")
                }
                .font(.subheadline)
                HStack {
                    TextField("Alert topic", text: $topic)
                        .font(.body.monospaced())
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onSubmit(save)
                    Button("Make one") { topic = Self.makeTopic(); save() }
                        .buttonStyle(.borderless)
                }
                if !topic.isEmpty && !valid {
                    Text("Use 8–64 letters, numbers, - or _.").font(.footnote).foregroundStyle(.red)
                }
                Toggle("Price alerts", isOn: $on)
                    .disabled(!valid)
                    .onChange(of: on) { save() }
                Button {
                    Task { await test() }
                } label: {
                    HStack { Text("Send a test alert"); if testing { Spacer(); ProgressView() } }
                }
                .disabled(!valid || testing)
                if let message { Text(message).font(.footnote).foregroundStyle(.secondary) }
            }
        } header: {
            Text("Price alerts")
        } footer: {
            if Account.shared.isSignedIn {
                Text("Anyone who knows this name can read your alerts, so keep it hard to guess. Prices are checked 4 times a day. You'll get one message per check, listing every card that reached its target.")
            }
        }
        .onAppear {
            topic = list.alertTopic ?? ""
            on = list.alertTopic == nil ? true : list.alertsOn
        }
    }

    private func save() {
        guard valid else { return }
        list.setAlerts(topic: topic, on: on)
    }

    /// Sends a test message straight to ntfy. No tags (ntfy turns them into emoji) and no personal details.
    private func test() async {
        guard valid, let url = URL(string: "https://ntfy.sh/\(topic)") else { return }
        save()
        testing = true
        defer { testing = false }
        var r = URLRequest(url: url)
        r.httpMethod = "POST"
        r.timeoutInterval = 15
        r.setValue("Comps test alert", forHTTPHeaderField: "Title")
        r.httpBody = Data("Alerts work. You'll get a message here when a watched card reaches its target.".utf8)
        let ok = ((try? await URLSession.shared.data(for: r))?.1 as? HTTPURLResponse).map { (200..<300).contains($0.statusCode) } ?? false
        message = ok ? "Test sent. Check the ntfy app." : "Couldn't reach ntfy. Check your connection and try again."
    }
}
