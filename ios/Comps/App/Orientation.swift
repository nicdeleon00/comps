import SwiftUI
import UIKit

/// Which way the app may turn.
///
/// The app used to be portrait only, so you couldn't turn the phone to look at a card the way you
/// would hold the real thing. Now everything turns, except the scanner: the camera's card-finding
/// works off an upright frame, so it stays portrait, and the phone is put back upright when it opens.
@MainActor
enum Orientation {
    /// What the app allows right now. The scene asks the app delegate for this on every rotation.
    private(set) static var mask: UIInterfaceOrientationMask = .allButUpsideDown

    /// Lets the phone turn (everything but the scanner).
    ///
    /// Widening doesn't ask the window to change shape: it already holds an orientation the app
    /// allows, so it stays as it is and turns only when the phone does. Asking for a geometry
    /// update here resizes the screen underneath the one that is closing, which is what made
    /// leaving the scanner look like a web page reflowing.
    static func free() { set(.allButUpsideDown, turn: false) }

    /// Holds the phone upright, and turns it back if it is already on its side.
    static func lockPortrait() { set(.portrait, turn: true) }

    private static func set(_ m: UIInterfaceOrientationMask, turn: Bool) {
        guard m != mask else { return }
        mask = m
        guard let scene = UIApplication.shared.connectedScenes.first(where: { $0 is UIWindowScene }) as? UIWindowScene else { return }
        if turn { scene.requestGeometryUpdate(.iOS(interfaceOrientations: m)) { _ in } }
        // Without this the bars keep the old orientation until the next turn.
        scene.keyWindow?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        MainActor.assumeIsolated { Orientation.mask }
    }
}
