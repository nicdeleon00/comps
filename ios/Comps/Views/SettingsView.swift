import SwiftUI
import SwiftData
import Vision

@MainActor
struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @AppStorage(Pref.haptics) private var haptics = true
    @AppStorage(Pref.scanSound) private var sound = false
    @AppStorage(Pref.scanCondition) private var scanCondition = "NM"
    @AppStorage(Pref.autoAccept) private var autoAccept = 0.8

    @State private var path: [SettingsRoute] = []

    var body: some View {
        NavigationStack(path: $path) {
            Form {
                AccountSection()


                Section {
                    Picker("Default condition", selection: $scanCondition) {
                        ForEach(CardCondition.allCases) { Text($0.rawValue).tag($0.rawValue) }
                    }
                    VStack(alignment: .leading) {
                        HStack { Text("Auto-accept matches"); Spacer(); Text("\(Int(autoAccept * 100))%+").foregroundStyle(.secondary).monospacedDigit() }
                        Slider(value: $autoAccept, in: 0.5...0.98)
                    }
                    Toggle("Haptics", isOn: $haptics)
                    Toggle("Shutter sound", isOn: $sound)
                } header: {
                    Text("Collection and CSV")
                } footer: {
                    Text("Import and export CSV from the menu on Collection.")
                }

                Section("About and data sources") {
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0")
                    Text("Prices from the Open TCG API (TCGplayer market prices). Card images belong to their owners.")
                        .font(.footnote).foregroundStyle(.secondary)
                    Link("Open TCG API", destination: URL(string: "https://openapi.tcgtracking.com/")!)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .navigationDestination(for: SettingsRoute.self) { route in
                switch route {
                case .signIn: SignInView()
                }
            }
            .task {
                // Screenshot mode opens Sign in the way a tap would.
                guard Screenshots.flag("-signin"), !Account.shared.isSignedIn else { return }
                try? await Task.sleep(for: .seconds(3))
                path.append(.signIn)
            }
        }
    }
}

/// What a website QR code asks for.
enum PairingCode {
    /// comps://connect?url=… — use this price site.
    case site(String)
}

/// Reads the QR codes on the website's Settings page.
@MainActor
struct PairingScanner: View {
    var onCode: (PairingCode) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var camera = CameraController(preset: .hd1920x1080)
    @State private var found = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            CameraPreview(session: camera.session).ignoresSafeArea()
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .strokeBorder(.white.opacity(0.85), lineWidth: 3)
                .frame(width: 240, height: 240)
            VStack {
                HStack {
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.headline).foregroundStyle(.white)
                            .frame(width: 40, height: 40).background(.ultraThinMaterial, in: Circle())
                            // 40 drawn, 44 to hit, as the scanner's own close button now is. The
                            // 2 pt comes out of the 16 below, so the circle doesn't move.
                            .padding(2)
                            .contentShape(Rectangle())
                    }
                }
                .padding(14)
                Spacer()
                Text("Point at the code on the website's Settings page")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.bottom, 40)
            }
        }
        .preferredColorScheme(.dark)
        .task {
            guard await CameraController.requestAccess() else { return }
            let request = VNDetectBarcodesRequest()
            request.symbologies = [.qr]
            camera.onFrame = { buffer in
                let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
                try? handler.perform([request])
                guard let payload = request.results?.first?.payloadStringValue, let code = PairingScanner.code(payload) else { return }
                Task { @MainActor in
                    guard !found else { return }
                    found = true
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    camera.stop()
                    onCode(code)
                }
            }
            camera.start()
        }
        .onDisappear { camera.stop() }
    }

    nonisolated static func code(_ s: String) -> PairingCode? {
        if let site = parse(s) { return .site(site.0) }
        return nil
    }

    nonisolated static func parse(_ s: String) -> (String, String?)? {
        if s.hasPrefix("http://") || s.hasPrefix("https://") { return (s, nil) }
        guard let comps = URLComponents(string: s), comps.scheme == "comps", let url = comps.queryItems?.first(where: { $0.name == "url" })?.value else { return nil }
        return (url, comps.queryItems?.first(where: { $0.name == "token" })?.value)
    }
}
