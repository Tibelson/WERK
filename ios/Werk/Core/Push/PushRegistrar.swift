import Foundation

/// Where the APNs device token comes from. Behind a protocol because the
/// simulator can't get a real one without a paid Apple account (no
/// `aps-environment` entitlement): tests use a fake, the app uses `APNsTokenProvider`.
protocol PushTokenProvider: Sendable {
    /// The hex device token, or nil when this device can't receive push.
    func deviceToken() async -> String?
}

/// Remembers which token this phone registered, so sign-out can remove it.
protocol PushTokenMemory: Sendable {
    func load() -> String?
    func save(_ token: String?)
}

struct UserDefaultsTokenMemory: PushTokenMemory {
    private static let key = "werk.push.registeredToken"
    func load() -> String? { UserDefaults.standard.string(forKey: Self.key) }
    func save(_ token: String?) { UserDefaults.standard.set(token, forKey: Self.key) }
}

/// `PUT /v1/me/devices` after sign-in (and on each start, which is safe: the
/// server upserts by token), `DELETE` before sign-out.
struct PushRegistrar: Sendable {
    let provider: any PushTokenProvider
    let memory: any PushTokenMemory

    /// Returns true when the server now has this phone's token.
    @discardableResult
    func register(with api: APIClient) async -> Bool {
        guard let token = await provider.deviceToken(), !token.isEmpty else { return false }
        do {
            try await api.registerDevice(token: token)
            memory.save(token)
            return true
        } catch {
            return false
        }
    }

    /// Best effort: sign-out must still work offline. The token is forgotten
    /// either way; the server also moves a token to whoever registers it next.
    func unregister(with api: APIClient) async {
        guard let token = memory.load() else { return }
        try? await api.unregisterDevice(token: token)
        memory.save(nil)
    }

    /// The account was deleted and the server already dropped its tokens:
    /// only the local memory needs clearing.
    func forget() {
        memory.save(nil)
    }

    /// `Data` → lowercase hex, the form APNs tokens are sent in.
    static func hex(_ token: Data) -> String {
        token.map { byte in
            let s = String(byte, radix: 16)
            return byte < 16 ? "0" + s : s
        }.joined()
    }
}
