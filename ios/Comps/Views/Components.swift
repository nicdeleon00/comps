import SwiftUI

/// Card art with a cached loader and a typeset placeholder.
struct CardImage: View {
    var url: URL?
    var name: String = ""
    var game: Game = .other
    var corner: CGFloat = 4

    @State private var image: UIImage?
    /// The width it's drawn at, rounded to a size bucket; nil until it has been laid out.
    @State private var bucket: Int?
    @Environment(\.displayScale) private var displayScale

    private struct Load: Equatable { var url: URL?; var bucket: Int? }

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
                    .transition(.opacity)
            } else {
                placeholder
            }
        }
        .aspectRatio(63.0 / 88.0, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: corner, style: .continuous).strokeBorder(.primary.opacity(0.08), lineWidth: 0.5))
        // VoiceOver reads the card's name, not "image" or the placeholder letter.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(name)
        .accessibilityAddTraits(.isImage)
        // Decoded at the size it's shown (not full size), so 1,000+ cards scroll without
        // filling memory. A bigger bucket only replaces the image once it's ready.
        .onGeometryChange(for: Int?.self) { [displayScale] geo in
            geo.size.width > 0 ? ImageLoader.bucket(geo.size.width * displayScale) : nil
        } action: { bucket = $0 }
        .task(id: Load(url: url, bucket: bucket)) {
            guard let url else { image = nil; return }
            guard let bucket else { return }
            if let hit = ImageLoader.shared.cached(url, bucket: bucket) { image = hit; return }
            let loaded = await ImageLoader.shared.image(for: url, bucket: bucket)
            guard !Task.isCancelled else { return }
            if image == nil {
                withAnimation(.easeOut(duration: 0.25)) { image = loaded }
            } else if let loaded {
                image = loaded
            }
        }
    }

    private var placeholder: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                LinearGradient(colors: [game.tint.opacity(0.22), game.tint.opacity(0.08)], startPoint: .top, endPoint: .bottom)
                Rectangle().fill(.background.opacity(0.9)).frame(height: geo.size.height * 0.12)
                Text(String(name.first ?? "?").uppercased())
                    .font(.system(size: geo.size.width * 0.38, weight: .bold, design: .default))
                    .foregroundStyle(game.tint.opacity(0.75))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }
}

struct DeltaLabel: View {
    var value: Double?
    var pill = false

    var body: some View {
        if let value, value.isFinite {
            let up = value >= 0
            HStack(spacing: 2) {
                Image(systemName: up ? "arrowtriangle.up.fill" : "arrowtriangle.down.fill").font(.system(size: 8))
                Text(Fmt.percent(abs(value), signed: false))
            }
            .font(.footnote.weight(.semibold).monospacedDigit())
            .foregroundStyle(up ? Color.up : Color.down)
            .padding(.horizontal, pill ? 7 : 0)
            .padding(.vertical, pill ? 3 : 0)
            .background(pill ? (up ? Color.up : Color.down).opacity(0.13) : .clear, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(up ? "Up" : "Down") \(Fmt.percent(abs(value), signed: false))")
        } else {
            Text("—").font(.footnote).foregroundStyle(.tertiary)
                .accessibilityLabel("Not enough price history yet")
        }
    }
}

struct GradeBadge: View {
    var grader: String?
    var grade: String?
    var condition: String? = nil
    var sealed = false

    var body: some View {
        if let grader, let grade {
            let tint = Grader(rawValue: grader.uppercased())?.tint ?? .primary
            Text("\(grader.uppercased()) \(grade)")
                .font(.caption2.weight(.bold))
                .foregroundStyle(tint)
                .padding(.horizontal, 6).padding(.vertical, 2.5)
                .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
        } else {
            Text(sealed ? "Sealed" : condition.map { $0 == "NM" ? "Raw" : "Raw · \($0)" } ?? "Raw")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.secondary)
                .padding(.horizontal, 6).padding(.vertical, 2.5)
                .background(.quaternary.opacity(0.6), in: RoundedRectangle(cornerRadius: 5, style: .continuous))
        }
    }
}

/// A row used for cards across Search and Deals.
struct CardRow<Trailing: View>: View {
    var card: CardSummary
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(spacing: 12) {
            CardImage(url: card.imageURL, name: card.name, game: card.gameKind)
                .frame(width: 42)
                .accessibilityHidden(true) // the name is right beside it; don't read it twice
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(Jumbo.name(card.name, setName: card.setName)).font(.body.weight(.semibold)).lineLimit(1)
                    if Jumbo.isJumbo(setName: card.setName) { JumboLabel() }
                }
                Text(card.subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            trailing()
        }
        .padding(.vertical, 2)
    }
}

extension View {
    /// Springy press feedback for custom buttons.
    func pressable() -> some View { buttonStyle(PressableStyle()) }

    /// A rounded card on the grouped background, like the website's panels.
    func panel(padding: CGFloat = 14, radius: CGFloat = 18) -> some View {
        self
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .shadow(color: .black.opacity(0.06), radius: 10, y: 3)
    }

    /// The soft drop shadow card art gets in grids and headers. Drawn from a plain rounded
    /// shape behind the card (pass the card's corner): shadowing the picture itself makes the
    /// phone work it out from the pixels on every frame, which stutters long lists.
    func cardShadow(corner: CGFloat = 4) -> some View {
        background(
            RoundedRectangle(cornerRadius: corner, style: .continuous)
                .fill(Color(.systemBackground))
                .shadow(color: .black.opacity(0.22), radius: 6, y: 3)
        )
    }
}

/// A small number with a label, used in headers (Collection, Master Sets).
struct StatTile: View {
    let title: String
    let value: String
    var note: String? = nil
    var progress: Double? = nil
    var tint: Color = .primary

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            Text(value).font(.title3.weight(.bold)).monospacedDigit().foregroundStyle(tint).lineLimit(1).minimumScaleFactor(0.6)
                .contentTransition(.numericText())
            if let progress {
                ProgressView(value: min(1, max(0, progress))).tint(progress >= 1 ? Color.up : Color.accentColor)
            }
            if let note { Text(note).font(.caption2).foregroundStyle(.secondary).lineLimit(2) }
        }
        .panel(padding: 12, radius: 14)
    }
}

/// Side by side, or one under the other at the accessibility text sizes, where a row
/// of several things no longer fits across the screen.
struct AdaptiveStack<Content: View>: View {
    /// How the items line up side by side (stacked, they line up on the leading edge).
    var alignment: VerticalAlignment = .center
    var spacing: CGFloat? = nil
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: spacing))
            : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
    }
}

/// A ring that fills as a set gets completed.
struct ProgressRing: View {
    let value: Double
    var lineWidth: CGFloat = 5

    var body: some View {
        ZStack {
            Circle().stroke(Color(.tertiarySystemFill), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(1, max(0, value)))
                .stroke(value >= 1 ? Color.up : Color.accentColor, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.smooth(duration: 0.6), value: value)
        }
    }
}

/// A small button in a controls band: sort, the list/grid switch, `Filters`.
///
/// This was five copies of the same 34 × 30 recipe in three shapes, and three of the five set a
/// fixed `frame(width:height:)` — which doesn't clip, so at the accessibility text sizes the glyph
/// grew straight past its own pill. `minWidth`/`minHeight` lets the pill grow with the glyph instead.
/// At the default size it draws at exactly 34 × 30, as all five did.
///
/// Wraps a label rather than being a button itself, because the five are a mix of `Button` and
/// `Menu`, and both want this as their `label:`.
struct BandButton<Label: View>: View {
    @ViewBuilder var label: Label

    var body: some View {
        label
            .font(.subheadline.weight(.semibold))
            .frame(minWidth: 34, minHeight: 30)
            .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .contentShape(Rectangle())
    }
}

/// The controls band's `Filters` button: one button for everything that narrows a list, carrying a
/// count of how much is on.
///
/// A control that changes what the list *is* stays in the band. A control that narrows it comes in
/// here. The count is the point rather than decoration: these are settings chosen once and left, so
/// without it a kept preference becomes an invisible one and the list looks broken instead of
/// filtered.
///
/// It counts only what is **holding something back**: a setting that narrows the list and is away
/// from its default. A widening, such as "showing sold out too", counts for nothing — a badge that
/// claims one filter while the page shows everything is worse than no badge, because it spends the
/// trust the number was put there to earn.
struct FiltersButton: View {
    let count: Int
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            BandButton {
                HStack(spacing: 5) {
                    Image(systemName: "line.3.horizontal.decrease")
                    if count > 0 {
                        Text(count.formatted())
                            .font(.caption2.weight(.bold)).monospacedDigit()
                            .foregroundStyle(Color.white)
                            .frame(minWidth: 17, minHeight: 17)
                            .background(Color.accentColor, in: Circle())
                    }
                }
                .padding(.horizontal, count > 0 ? 9 : 0)
            }
        }
        .accessibilityLabel(count == 0 ? "Filters" : "Filters, \(count) on")
    }
}

/// What a `FiltersButton` opens: the narrowing controls, and a way to put them all back.
///
/// The same chrome wherever it is used, so the one button never opens two different-looking sheets.
/// Medium height — these are a handful of controls, not a page.
struct FiltersSheet<Content: View>: View {
    /// Whether anything is away from its default, so `Reset` can say whether it would do anything.
    /// Not the button's count: a widening doesn't count there but there is still something to undo.
    var changed = false
    var reset: () -> Void = {}
    @ViewBuilder var content: Content

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form { content }
                .navigationTitle("Filters")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Reset") { withAnimation(.snappy) { reset() } }.disabled(!changed)
                    }
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
                }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

/// A row of pill buttons that scrolls sideways (filters such as deal types).
struct ChipBar<Value: Hashable>: View {
    let options: [(Value, String)]
    @Binding var selection: Value
    /// Transparent space above and below each chip, taking the tap target past the capsule without
    /// drawing a bigger one. The caller gives the same number of points back out of its own row, or
    /// the bar simply gets taller — which is why this is asked for rather than assumed.
    var grow: CGFloat = 0

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(options, id: \.1) { option in
                    let on = option.0 == selection
                    Button {
                        withAnimation(.snappy) { selection = option.0 }
                    } label: {
                        Text(option.1)
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 13).padding(.vertical, 7)
                            .foregroundStyle(on ? Color.white : .primary)
                            .background(on ? Color.accentColor : Color(.tertiarySystemFill), in: Capsule())
                            .padding(.vertical, grow)
                            // Squares off the hit area even where grow is 0: a capsule's rounded ends
                            // aren't hittable at the corners, and nothing is drawn differently.
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .sensoryFeedback(.selection, trigger: on)
                }
            }
            .padding(.horizontal, 1)
        }
    }
}

struct PressableStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.spring(response: 0.3, dampingFraction: 0.6), value: configuration.isPressed)
    }
}

/// A red band across a card's picture that reads CHINESE (a Chinese card has no market price).
struct LanguageBanner: ViewModifier {
    var on: Bool

    func body(content: Content) -> some View {
        content.overlay {
            if on {
                GeometryReader { geo in
                    Text("CHINESE")
                        .font(.system(size: max(6, geo.size.width * 0.15), weight: .heavy))
                        .tracking(geo.size.width * 0.008)
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .frame(width: geo.size.width * 1.4, height: max(8, geo.size.width * 0.22))
                        .background(Color(red: 0.84, green: 0.15, blue: 0.24))
                        .shadow(color: .black.opacity(0.3), radius: 1.5, y: 1)
                        .rotationEffect(.degrees(-28))
                        .position(x: geo.size.width / 2, y: geo.size.height / 2)
                }
                .clipped()
                .allowsHitTesting(false)
                .accessibilityLabel("Chinese card")
            }
        }
    }
}

extension View {
    /// Marks a card's picture as a Chinese card.
    func chineseBanner(_ on: Bool) -> some View { modifier(LanguageBanner(on: on)) }
}

/// The small CHINESE label next to a card's name.
struct ChineseLabel: View {
    var body: some View {
        Text("CHINESE")
            .font(.caption2.weight(.heavy))
            .foregroundStyle(.white)
            .padding(.horizontal, 5).padding(.vertical, 1.5)
            .background(Color(red: 0.84, green: 0.15, blue: 0.24), in: RoundedRectangle(cornerRadius: 4, style: .continuous))
    }
}
