import Foundation
import Observation

/// Sales, gifts and shared wishlists (the same tables and database functions the website uses).
struct Sale: Codable, Identifiable, Hashable {
    var id: String
    var cardId: String
    var name: String
    var setName: String?
    var number: String?
    var image: String?
    var variant: String?
    var grader: String?
    var grade: String?
    var condition: String
    var language: String?
    var quantity: Int
    var price: Double
    var fees: Double
    var cost: Double?
    var soldAt: String
    var deleted: Bool

    var received: Double { price * Double(quantity) - fees }
    /// nil when we don't know what was paid.
    var made: Double? { cost.map { received - $0 * Double(quantity) } }
}

struct Gift: Codable, Identifiable, Hashable {
    var id: String
    var fromUser: String
    var toUser: String
    var name: String
    var number: String?
    var quantity: Int
}

struct WishPerson: Codable, Identifiable, Hashable {
    var userId: String
    var handle: String
    var name: String?
    var id: String { userId }
    var shown: String { name?.isEmpty == false ? name! : "@\(handle)" }
}

struct Wish: Codable, Hashable, Identifiable {
    var cardId: String
    var variant: String?
    var handled: Bool
    var mine: Bool
    var id: String { "\(cardId)|\(variant ?? "")" }
}

@MainActor
enum CollectorAPI {
    private static var account: Account { Account.shared }

    private static func read<T: Decodable>(_ path: String) async throws -> T {
        try Wire.decoder.decode(T.self, from: try await account.rest(path))
    }

    private static func rpc<T: Decodable>(_ fn: String, _ args: [String: Any]) async throws -> T {
        try Wire.decoder.decode(T.self, from: try await account.rest("rpc/\(fn)", method: "POST", json: args))
    }

    static func sales() async throws -> [Sale] {
        var out: [Sale] = []
        for _ in 0..<100 {
            let page: [Sale] = try await read("sales?select=*&deleted=eq.false&order=created_at.desc,id.asc&limit=1000&offset=\(out.count)")
            if page.isEmpty { break }
            out += page
        }
        return out
    }

    static func record(_ h: Holding, quantity: Int, price: Double, fees: Double, date: Date) async throws {
        var row: [String: Any] = ["id": UUID().uuidString.lowercased(), "card_id": h.cardID, "name": h.name, "condition": h.condition,
                                  "quantity": quantity, "price": price, "fees": fees, "sold_at": Fmt.day(date),
                                  "created_at": Int64(Date().timeIntervalSince1970 * 1000)]
        if let v = h.setName { row["set_name"] = v }
        if let v = h.number { row["number"] = v }
        if let v = h.imageURL { row["image"] = v }
        if let v = h.variant { row["variant"] = v }
        if let v = h.grader { row["grader"] = v }
        if let v = h.grade { row["grade"] = v }
        if let v = h.language { row["language"] = v }
        if let v = h.costBasis { row["cost"] = v }
        _ = try await account.rest("sales", method: "POST", json: row)
    }

    /// Never removed: an undone sale is marked.
    static func markUndone(_ id: String) async throws {
        _ = try await account.rest("sales?id=eq.\(id)", method: "PATCH", json: ["deleted": true])
    }

    static func gifts() async throws -> [Gift] { try await read("gifts?status=eq.open&select=*&order=created_at.desc&limit=100") }

    static func give(holding: String, to: String, copies: Int) async throws {
        _ = try await account.rest("rpc/give_card", method: "POST", json: ["holding": holding, "recipient": to, "copies": copies])
    }

    /// "accepted", "declined" or "cancelled".
    static func answer(_ gift: String, _ answer: String) async throws {
        _ = try await account.rest("rpc/answer_gift", method: "POST", json: ["gift": gift, "answer": answer])
    }

    static func wishPeople() async throws -> [WishPerson] { try await rpc("wishlists", [:]) }
    static func wishes(of user: String) async throws -> [Wish] { try await rpc("wishlist_of", ["owner": user]) }

    static func mark(_ wish: Wish, of owner: String, on: Bool) async throws {
        if on {
            _ = try await account.rest("wish_marks", method: "POST", json: ["owner": owner, "card_key": wish.id])
        } else {
            let key = wish.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
            _ = try await account.rest("wish_marks?owner=eq.\(owner)&card_key=eq.\(key)&by_user=eq.\(account.userID ?? "")", method: "DELETE")
        }
    }
}

/// How many cards are waiting for you to accept.
///
/// A gift nobody knows about is a gift nobody accepts, so the Collectors tab carries the count the
/// way Mail carries unread post. Kept in one place so the badge and the list never disagree: the
/// list refreshes it after every answer, and the app refreshes it whenever it comes forward.
@MainActor
@Observable
final class GiftCount {
    static let shared = GiftCount()

    private(set) var waiting = 0

    /// Only cards coming to you. Your own offers, still unanswered, are not news.
    func refresh() async {
        guard Account.shared.isSignedIn, let me = Account.shared.userID else { waiting = 0; return }
        guard let open = try? await CollectorAPI.gifts() else { return }
        waiting = open.filter { $0.toUser == me }.count
    }

    /// After signing out there is nobody to be waiting for.
    func clear() { waiting = 0 }
}
