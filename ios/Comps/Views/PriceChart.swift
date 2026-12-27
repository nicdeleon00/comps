import SwiftUI
import Charts

/// One chart for every screen (docs/design/charts.md): a value over time with the same line, fill,
/// axes, grid, end dot, range picker, selection and states. Screens hand it points and read the
/// selected point back to drive their big number.

struct ChartPoint: Hashable {
    var date: Date
    var value: Double
}

/// The range options, the same everywhere: 1M 3M 6M 1Y All.
enum ChartRange: String, CaseIterable, Identifiable {
    case m1 = "1M", m3 = "3M", m6 = "6M", y1 = "1Y", all = "All"
    var id: String { rawValue }

    var days: Int? {
        switch self {
        case .m1: 30
        case .m3: 90
        case .m6: 180
        case .y1: 365
        case .all: nil
        }
    }

    /// The label the change pill uses: "in 3M".
    var changeLabel: String { self == .all ? "all time" : "in \(rawValue)" }

    /// Points inside the range, counted back from the newest point.
    func apply(_ points: [ChartPoint]) -> [ChartPoint] {
        guard let days, let last = points.last?.date else { return points }
        let from = last.addingTimeInterval(-Double(days) * 86_400)
        return points.filter { $0.date >= from }
    }

    /// Ranges worth showing: hide one when the data is shorter than it needs. `All` always stays.
    static func available(for points: [ChartPoint]) -> [ChartRange] {
        guard let first = points.first?.date, let last = points.last?.date else { return [.all] }
        let span = last.timeIntervalSince(first) / 86_400
        return allCases.filter { r in r.days.map { span >= Double($0) * 0.5 } ?? true }
    }

    private static func key(_ kind: String) -> String { "chartRange.\(kind)" }
    /// Remembered per kind of chart (card, collection, binder...), not per screen.
    static func remembered(_ kind: String) -> ChartRange {
        UserDefaults.standard.string(forKey: key(kind)).flatMap(ChartRange.init(rawValue:)) ?? .m3
    }
    static func remember(_ range: ChartRange, kind: String) {
        UserDefaults.standard.set(range.rawValue, forKey: key(kind))
    }
}

enum ChartLoad { case loading, ready, failed }

struct PriceChart: View {
    var points: [ChartPoint]
    /// Plain accent instead of green/red, for things that aren't money (set progress).
    var accentOnly = false
    /// Which kind of chart this is; the picked range is remembered per kind.
    var kind: String
    var what: String
    var height: CGFloat = 200
    var load: ChartLoad = .ready
    var retry: () -> Void = {}
    /// The selected point while a finger is down; nil when nothing is selected.
    @Binding var selected: ChartPoint?
    /// The range in use, so the screen can say "in 3M" next to its change pill.
    @Binding var range: ChartRange

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// How much of the line has drawn in, left to right.
    @State private var drawn: CGFloat = 0

    init(points: [ChartPoint], accentOnly: Bool = false, kind: String, what: String, height: CGFloat = 200,
         load: ChartLoad = .ready, retry: @escaping () -> Void = {},
         selected: Binding<ChartPoint?>, range: Binding<ChartRange>) {
        self.points = points; self.accentOnly = accentOnly; self.kind = kind; self.what = what
        self.height = height; self.load = load; self.retry = retry
        self._selected = selected; self._range = range
    }

    private var shown: [ChartPoint] { range.apply(points) }

    private var tint: Color {
        if accentOnly { return .accentColor }
        guard let a = shown.first?.value, let b = shown.last?.value else { return .secondary }
        return b >= a ? .up : .down
    }

    var body: some View {
        VStack(spacing: 10) {
            plot
            let options = ChartRange.available(for: points)
            if options.count > 1 && load == .ready && points.count >= 2 {
                Picker("Range", selection: Binding(get: { range }, set: { range = $0; ChartRange.remember($0, kind: kind) })) {
                    ForEach(options) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
            }
        }
    }

    @ViewBuilder private var plot: some View {
        switch load {
        case .loading:
            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color(.tertiarySystemFill))
                .frame(height: height)
                .redacted(reason: .placeholder)
                .accessibilityLabel("Loading the chart")
        case .failed:
            VStack(spacing: 6) {
                Text("Couldn't load the chart.").font(.subheadline)
                Button("Try again", action: retry).font(.subheadline.weight(.semibold)).frame(minHeight: 44)
            }
            .frame(maxWidth: .infinity, minHeight: height)
        case .ready:
            if points.count < 2 {
                emptyBox("Not enough history yet.", "The chart fills in as prices are saved.")
            } else if shown.count < 2 {
                emptyBox("Nothing in this range.", nil)
            } else {
                chart
            }
        }
    }

    private func emptyBox(_ title: String, _ sub: String?) -> some View {
        VStack(spacing: 4) {
            Text(title).font(.subheadline).foregroundStyle(.secondary)
            if let sub { Text(sub).font(.footnote).foregroundStyle(.tertiary) }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity, minHeight: height)
        .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var long: Bool {
        guard let a = shown.first?.date, let b = shown.last?.date else { return false }
        return b.timeIntervalSince(a) > 300 * 86_400
    }

    private var chart: some View {
        let data = shown
        let lo = data.map(\.value).min() ?? 0
        let hi = data.map(\.value).max() ?? 1
        let pad = max((hi - lo) * 0.12, 0.5)
        let tint = self.tint
        return Chart {
            ForEach(data, id: \.date) { p in
                AreaMark(x: .value("Day", p.date), yStart: .value("Low", lo - pad), yEnd: .value("Value", p.value))
                    .interpolationMethod(.linear)
                    .foregroundStyle(LinearGradient(colors: [tint.opacity(0.2), tint.opacity(0)], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Day", p.date), y: .value("Value", p.value))
                    .interpolationMethod(.linear)
                    .foregroundStyle(tint)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
            if let s = selected {
                RuleMark(x: .value("Selected", s.date)).foregroundStyle(.secondary.opacity(0.5))
                PointMark(x: .value("Day", s.date), y: .value("Value", s.value)).foregroundStyle(tint).symbolSize(70)
            } else if let last = data.last {
                PointMark(x: .value("Day", last.date), y: .value("Value", last.value)).foregroundStyle(tint).symbolSize(70)
            }
        }
        .chartYScale(domain: (lo - pad)...(hi + pad))
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                AxisGridLine().foregroundStyle(.quaternary)
                AxisValueLabel { if let d = v.as(Double.self) { Text(Self.axisMoney(d)).font(.caption2).foregroundStyle(.secondary) } }
            }
        }
        .chartXAxis {
            // Past ~10 months the marks land on Jan 1, so the labels say month and year.
            AxisMarks(values: .automatic(desiredCount: 3)) { _ in
                if long { AxisValueLabel(format: .dateTime.month(.abbreviated).year()) }
                else { AxisValueLabel(format: .dateTime.month(.abbreviated).day()) }
            }
        }
        .chartOverlay { proxy in
            GeometryReader { geo in
                Rectangle().fill(.clear).contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 0)
                        .onChanged { g in
                            guard let plotFrame = proxy.plotFrame else { return }
                            let x = g.location.x - geo[plotFrame].origin.x
                            guard let date: Date = proxy.value(atX: x) else { return }
                            selected = data.min { abs($0.date.timeIntervalSince(date)) < abs($1.date.timeIntervalSince(date)) }
                        }
                        .onEnded { _ in selected = nil })
            }
        }
        .sensoryFeedback(.selection, trigger: selected)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(what) over \(range.rawValue)")
        .accessibilityValue("From \(Fmt.money(data.first?.value)) to \(Fmt.money(data.last?.value))")
        .frame(height: height)
        .animation(reduceMotion ? nil : .smooth, value: range)
        // Draws in once when it appears; with Reduce Motion it's simply there.
        .mask(alignment: .leading) {
            GeometryReader { g in
                Rectangle().frame(width: (g.size.width) * (reduceMotion ? 1 : drawn))
            }
            .padding(-8)
        }
        .onAppear {
            guard drawn == 0 else { return }
            withAnimation(.easeOut(duration: 0.7)) { drawn = 1 }
        }
    }

    /// Whole dollars from $10, cents under $10, "$12k" over $10,000.
    static func axisMoney(_ v: Double) -> String {
        if abs(v) >= 10_000 { return "$\(Int((v / 1000).rounded()))k" }
        if abs(v) >= 10 { return "$\(Int(v.rounded()))" }
        return String(format: "$%.2f", v)
    }
}
