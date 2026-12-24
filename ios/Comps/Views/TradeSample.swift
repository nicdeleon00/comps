import SwiftUI
import SwiftData

/// Stand-in cards, so the screenshots never show a real collection.
///
/// Split out of TradeView.swift, which had grown to 1,116 lines. Unchanged otherwise.

enum TradeSample {
    static let me = Trader(userId: "a", handle: "ash_k", name: "Ash", area: "Springfield", bio: nil, shareCollection: false, createdAt: Date().timeIntervalSince1970 * 1000)
    static let misty = Trader(userId: "b", handle: "misty_trades", name: "Misty", area: "Shelbyville", bio: "Water types and alt arts. Meet at the Shelbyville card shop on weekends.", shareCollection: true, createdAt: (Date().timeIntervalSince1970 - 90 * 86400) * 1000)
    static let brock = Trader(userId: "c", handle: "brock", name: "Brock", area: "Springfield", bio: nil, shareCollection: false, createdAt: Date().timeIntervalSince1970 * 1000)
    static let traders = [misty, brock]
    static let pikachu = TradeCard(cardId: "tcg:250303", name: "Pikachu", setName: "Celebrations", number: "005", image: "https://tcgplayer-cdn.tcgplayer.com/product/250303_200w.jpg")
    static let mistyList = [
        TradeCard(cardId: "tcg:246723", name: "Umbreon VMAX (Alternate Art Secret)", setName: "Evolving Skies", number: "215", image: "https://tcgplayer-cdn.tcgplayer.com/product/246723_200w.jpg"),
        TradeCard(cardId: "tcg:509980", name: "Charizard ex", setName: "Obsidian Flames", number: "223", image: "https://tcgplayer-cdn.tcgplayer.com/product/509980_200w.jpg"),
        TradeCard(cardId: "tcg:517051", name: "Mew ex", setName: "Scarlet & Violet 151", number: "205", image: "https://tcgplayer-cdn.tcgplayer.com/product/517051_200w.jpg", grader: "PSA", grade: "10"),
    ]
    static let mistyCollection = [TradeCard(cardId: "tcg:246733", name: "Rayquaza VMAX (Alternate Art Secret)", setName: "Evolving Skies", number: "218", image: "https://tcgplayer-cdn.tcgplayer.com/product/246733_200w.jpg")]
    static let myList = [pikachu]
    static let offers: [TradeOffer] = {
        let now = Date().timeIntervalSince1970 * 1000
        return [
            TradeOffer(id: "o1", fromUser: "b", toUser: "a", parentId: nil, status: .open, give: [{ var c = mistyList[1]; c.value = 85.74; return c }()], get: [{ var p = pikachu; p.quantity = 2; p.value = 3.97; return p }()],
                       cash: 0, message: "Hey! Would you do two of your Pikachus for my Charizard?", createdAt: now - 3 * 3_600_000, updatedAt: now - 3 * 3_600_000),
            TradeOffer(id: "o2", fromUser: "a", toUser: "c", parentId: nil, status: .accepted, give: [pikachu], get: [], cash: -5, message: nil, createdAt: now - 50 * 3_600_000, updatedAt: now - 30 * 3_600_000),
        ]
    }()
    static let messages = [TradeMessage(id: "m1", offerId: "o1", fromUser: "a", body: "Maybe! What condition is it in?", createdAt: Date().timeIntervalSince1970 * 1000 - 2 * 3_600_000)]
}
