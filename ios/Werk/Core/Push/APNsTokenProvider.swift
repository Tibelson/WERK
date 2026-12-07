import UIKit
import UserNotifications

/// Asks iOS for an APNs token through the app delegate. On the simulator
/// without the push entitlement iOS calls the failure callback, and this
/// returns nil, so nothing is registered. Uses provisional authorisation:
/// no permission prompt; alerts land quietly in Notification Centre.
@MainActor
final class APNsTokenProvider: PushTokenProvider {
    static let shared = APNsTokenProvider()

    private var waiting: [CheckedContinuation<String?, Never>] = []
    private var round = 0

    nonisolated func deviceToken() async -> String? {
        await request()
    }

    private func request() async -> String? {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge, .provisional])
        return await withCheckedContinuation { continuation in
            waiting.append(continuation)
            guard waiting.count == 1 else { return }
            round += 1
            let thisRound = round
            UIApplication.shared.registerForRemoteNotifications()
            // iOS may never call back (no network to APNs): give up after 10 s.
            Task {
                try? await Task.sleep(for: .seconds(10))
                if self.round == thisRound { self.finish(nil) }
            }
        }
    }

    func didRegister(_ token: Data) { finish(PushRegistrar.hex(token)) }
    func didFail() { finish(nil) }

    private func finish(_ token: String?) {
        let pending = waiting
        waiting = []
        round += 1
        for continuation in pending { continuation.resume(returning: token) }
    }
}

final class WerkAppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        APNsTokenProvider.shared.didRegister(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error) {
        APNsTokenProvider.shared.didFail()
    }
}
