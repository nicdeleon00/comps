import SwiftUI
import UIKit

/// The short moments after adding cards or recording a sale. Never in the way: taps pass through,
/// it's gone in about a second and a half, and with Reduce Motion only the haptic happens.
@MainActor
@Observable
final class Celebration {
    static let shared = Celebration()

    struct Moment: Equatable {
        let id = UUID()
        var images: [URL?]
        var title: String
        var sale = false
    }

    private(set) var moment: Moment?

    func added(_ images: [URL?], count: Int) {
        guard count > 0 else { return }
        show(Moment(images: Array(images.prefix(5)), title: count == 1 ? "Added to your collection" : "Added \(count) cards"))
    }

    func sold(_ amount: String) { show(Moment(images: [], title: "Sold · \(amount)", sale: true)) }

    private func show(_ next: Moment) {
        if UserDefaults.standard.object(forKey: Pref.haptics) as? Bool ?? true {
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        }
        moment = next
        Task {
            try? await Task.sleep(for: .seconds(1.5))
            if moment?.id == next.id { moment = nil }
        }
    }
}

struct CelebrationOverlay: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if let m = Celebration.shared.moment, !reduceMotion {
                Reveal(moment: m).id(m.id).transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.25), value: Celebration.shared.moment)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Cards fanning out of a stack like a freshly opened pack, or a mark that pops for a sale.
private struct Reveal: View {
    let moment: Celebration.Moment
    @State private var out = false

    var body: some View {
        VStack(spacing: 20) {
            if moment.sale {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: 84))
                    .foregroundStyle(.green)
                    .scaleEffect(out ? 1 : 0.3)
                    .rotationEffect(.degrees(out ? 0 : -30))
            } else {
                ZStack {
                    ForEach(Array(moment.images.enumerated()), id: \.offset) { i, url in
                        let spread = Double(i) - Double(moment.images.count - 1) / 2
                        CardImage(url: url, name: "", game: .pokemon, corner: 8)
                            .frame(width: 118)
                            .shadow(radius: 8, y: 4)
                            .rotation3DEffect(.degrees(out ? 0 : 90), axis: (x: 0, y: 1, z: 0))
                            .rotationEffect(.degrees(out ? spread * 9 : 0), anchor: .bottom)
                            .offset(x: out ? spread * 46 : 0, y: out ? abs(spread) * 10 : 40)
                            .animation(.spring(duration: 0.5, bounce: 0.3).delay(Double(i) * 0.07), value: out)
                    }
                }
            }
            Text(moment.title)
                .font(.headline)
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.regularMaterial, in: Capsule())
                .opacity(out ? 1 : 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .animation(.spring(duration: 0.45, bounce: 0.35), value: out)
        .onAppear { out = true }
    }
}
