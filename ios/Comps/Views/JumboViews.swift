import SwiftUI

/// Jumbo cards: the oversized copies of promos (docs/design/jumbo.md). A card is a Jumbo when
/// its set name has the word "jumbo" in it, so no stored data changes.
enum Jumbo {
    private static let word = try? NSRegularExpression(pattern: #"\bjumbo\b"#, options: [.caseInsensitive])

    static func isJumbo(setName: String?) -> Bool {
        guard let setName, !setName.isEmpty, let word else { return false }
        return word.firstMatch(in: setName, range: NSRange(setName.startIndex..., in: setName)) != nil
    }
}

/// The small JUMBO label next to a card's name. Grey, not red: red is for the Chinese warning.
struct JumboLabel: View {
    var body: some View {
        Text("JUMBO")
            .font(.caption2.weight(.heavy))
            .foregroundStyle(.primary)
            .padding(.horizontal, 5).padding(.vertical, 1.5)
            .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 4, style: .continuous))
            .fixedSize()
            .accessibilityLabel("Jumbo card")
    }
}

/// The JUMBO tag in the bottom-left corner of a card's picture, where no name is beside it.
private struct JumboTag: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottomLeading) {
            if on {
                GeometryReader { geo in
                    // Small tiles (under 64 pt) get just "J"; VoiceOver still says "Jumbo card".
                    Text(geo.size.width < 64 ? "J" : "JUMBO")
                        .font(.system(size: 10, weight: .heavy))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .fixedSize()
                        .padding(.horizontal, 5).padding(.vertical, 2)
                        .background(.black.opacity(0.62), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
                        .padding(geo.size.width < 64 ? 3 : 6)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                }
                .allowsHitTesting(false)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Jumbo card")
            }
        }
    }
}

extension View {
    /// Marks a card's picture as a Jumbo card.
    func jumboTag(_ on: Bool) -> some View { modifier(JumboTag(on: on)) }
}
