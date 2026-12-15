import SwiftUI

/// Jumbo cards: the oversized copies of promos (docs/design/jumbo.md). A card is a Jumbo when
/// its set name has the word "jumbo" in it, so no stored data changes.
enum Jumbo {
    private static let word = try? NSRegularExpression(pattern: #"\bjumbo\b"#, options: [.caseInsensitive])

    static func isJumbo(setName: String?) -> Bool {
        guard let setName, !setName.isEmpty, let word else { return false }
        return word.firstMatch(in: setName, range: NSRange(setName.startIndex..., in: setName)) != nil
    }

    /// " - XY17", " - 74/111": the number TCGplayer puts in Jumbo names.
    private static let number = try? NSRegularExpression(pattern: #"\s+-\s+[A-Za-z]*\d+[A-Za-z]*(?:/[A-Za-z]*\d+[A-Za-z]*)?(?=\s|$|\()"#)
    /// A trailing "(XY Black Star Promos)".
    private static let bracket = try? NSRegularExpression(pattern: #"\s*\(([^()]*)\)\s*$"#)

    /// A Jumbo card's name as people say it, and where it came from (docs/design/jumbo.md,
    /// "Display name"): "Charizard EX - XY17 (XY Black Star Promos)" → "Charizard EX", from
    /// "XY Black Star Promos". "(Unnumbered)" is dropped. Other cards are left as they are.
    /// Only for showing: the stored name never changes.
    static func display(_ name: String, setName: String?) -> (name: String, origin: String?) {
        guard isJumbo(setName: setName), let number, let bracket else { return (name, nil) }
        var s = number.stringByReplacingMatches(in: name, range: NSRange(name.startIndex..., in: name), withTemplate: "")
        var origin: String?
        if let m = bracket.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)),
           let whole = Range(m.range, in: s), let inner = Range(m.range(at: 1), in: s) {
            let text = s[inner].trimmingCharacters(in: .whitespaces)
            s.removeSubrange(whole)
            if text.lowercased() != "unnumbered", !text.isEmpty { origin = text }
        }
        let clean = s.trimmingCharacters(in: .whitespaces)
        return (clean.isEmpty ? name : clean, origin)
    }

    static func name(_ name: String, setName: String?) -> String { display(name, setName: setName).name }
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
