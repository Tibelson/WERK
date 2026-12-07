import Foundation
import Security

/// The signed-in user's tokens. Lives in the Keychain only (rules/ios.md).
struct Session: Codable, Sendable, Equatable {
    var accessToken: String
    var refreshToken: String
    var userId: String
    var phone: String
    var role: String
}

/// Holds the current session and makes token refresh single-flight: when
/// several requests hit a 401 at once, only one refresh goes to the server
/// (refresh tokens rotate, so a second refresh would sign the user out).
actor SessionStore {
    private var current: Session?
    private var refreshing: Task<Session, any Error>?
    private let persist: @Sendable (Session?) -> Void

    init(initial: Session?, persist: @escaping @Sendable (Session?) -> Void) {
        self.current = initial
        self.persist = persist
    }

    var session: Session? { current }
    var accessToken: String? { current?.accessToken }

    func set(_ session: Session?) {
        current = session
        persist(session)
    }

    /// Rotates the token pair. Throws `APIError.unauthorized` (and clears the
    /// session) when the server refuses the refresh token.
    func refresh(using exchange: @escaping @Sendable (String) async throws -> TokenPairDTO) async throws {
        if let inFlight = refreshing {
            _ = try await inFlight.value
            return
        }
        guard let old = current else { throw APIError.unauthorized }
        let task = Task<Session, any Error> {
            let pair = try await exchange(old.refreshToken)
            var next = old
            next.accessToken = pair.accessToken
            next.refreshToken = pair.refreshToken
            return next
        }
        refreshing = task
        defer { refreshing = nil }
        do {
            set(try await task.value)
        } catch APIError.unauthorized {
            set(nil)
            throw APIError.unauthorized
        } catch let APIError.server(status, _, _) where status == 401 {
            set(nil)
            throw APIError.unauthorized
        }
    }
}

/// Generic-password Keychain item holding the encoded `Session`.
enum KeychainStore {
    private static let service = "com.werk.ios"
    private static let account = "session"

    static func load() -> Session? {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }

    static func save(_ session: Session?) {
        SecItemDelete(baseQuery as CFDictionary)
        guard let session, let data = try? JSONEncoder().encode(session) else { return }
        var query = baseQuery
        query[kSecValueData as String] = data
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(query as CFDictionary, nil)
    }

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}
