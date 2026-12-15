import UIKit
import ImageIO

/// Memory + disk cached image loading with request de-duplication.
///
/// Images are decoded at the size they are shown, not at full size. A card scan is
/// about 734×1024 px (~3 MB once decoded), but a list row shows it 44 pt wide
/// (132 px on a 3x phone, ~100 KB). Decoding full size meant the memory cache held
/// only ~30 cards, so scrolling a big collection kept decoding the same images again.
actor ImageLoader {
    static let shared = ImageLoader()

    private let memory = NSCache<NSString, UIImage>()
    private var inflight: [String: Task<UIImage?, Never>] = [:]
    private let session: URLSession

    init() {
        let config = URLSessionConfiguration.default
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?.appendingPathComponent("card-images")
        config.urlCache = URLCache(memoryCapacity: 24 << 20, diskCapacity: 400 << 20, directory: dir)
        config.requestCachePolicy = .returnCacheDataElseLoad
        config.timeoutIntervalForRequest = 20
        session = URLSession(configuration: config)
        memory.countLimit = 1500
        // Capped by size too: a long scan session shows hundreds of card images.
        memory.totalCostLimit = 96 << 20
    }

    /// Rounds a wanted width (in pixels) up to one of a few sizes, so the same card shown
    /// at 36, 38 and 44 pt shares one decoded image. 0 means full size.
    nonisolated static func bucket(_ pixels: CGFloat) -> Int {
        guard pixels.isFinite, pixels > 0 else { return 0 }
        for b in [160, 320, 640] where pixels <= CGFloat(b) { return b }
        return 0
    }

    private nonisolated static func key(_ url: URL, _ bucket: Int) -> String {
        "\(bucket)|\(url.absoluteString)"
    }

    nonisolated func cached(_ url: URL, bucket: Int = 0) -> UIImage? {
        memory.object(forKey: Self.key(url, bucket) as NSString)
    }

    private static func bytes(_ image: UIImage) -> Int {
        if let cg = image.cgImage { return cg.bytesPerRow * cg.height }
        return Int(image.size.width * image.scale * image.size.height * image.scale * 4)
    }

    /// `bucket` is from `ImageLoader.bucket(_:)`: the widest the image needs to be, in pixels.
    func image(for url: URL, bucket: Int = 0) async -> UIImage? {
        let key = Self.key(url, bucket)
        if let hit = memory.object(forKey: key as NSString) { return hit }
        if let task = inflight[key] { return await task.value }
        let session = self.session
        let task = Task<UIImage?, Never> {
            guard let result = (try? await session.data(from: url)) else { return nil }
            let (data, response) = result
            guard ((response as? HTTPURLResponse)?.statusCode ?? 200) < 400 else { return nil }
            return Self.decode(data, bucket: bucket)
        }
        inflight[key] = task
        let image = await task.value
        inflight[key] = nil
        if let image { memory.setObject(image, forKey: key as NSString, cost: Self.bytes(image)) }
        return image
    }

    /// Decodes straight to the wanted size with ImageIO, so the full-size bitmap is never made.
    private nonisolated static func decode(_ data: Data, bucket: Int) -> UIImage? {
        if bucket > 0, let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) {
            // A card is taller than wide (63:88), so the longest side is the height.
            let longest = Int((CGFloat(bucket) * 88 / 63).rounded(.up))
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceShouldCacheImmediately: true,
                kCGImageSourceThumbnailMaxPixelSize: longest,
            ]
            if let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
                return UIImage(cgImage: cg)
            }
        }
        guard let image = UIImage(data: data) else { return nil }
        return image.preparingForDisplay() ?? image
    }
}
