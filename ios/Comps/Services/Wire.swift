import Foundation

/// Reading what the account server sends back.
///
/// Its rows come in snake_case, so every caller needs the same decoder. Four places were each
/// building their own; they all share this one now, so the day the wire format needs anything else
/// — a date strategy, a key the server renamed — there is one place to say it.
enum Wire {
    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }()
}

/// A card as another collector's list or shared collection describes it.
///
/// Trade cards and shared-collection cards are rows from two different endpoints and keep their own
/// fields, but they name a card the same way, so the two things every screen asks of them — the
/// picture, and the line under the name — are written once here.
protocol CardFacing {
    var cardId: String { get }
    var image: String? { get }
    var setName: String? { get }
    var number: String? { get }
}

extension CardFacing {
    var imageURL: URL? { ImageURL.others(cardID: cardId, image) }

    /// "Neo Destiny · #106", with whatever is missing left out rather than showing as a gap.
    func detailLine(_ extra: String?...) -> String {
        ([setName, number.map { "#\($0)" }] + extra)
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }
}
