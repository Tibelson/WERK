import Foundation
import Observation
import SwiftData

/// App-wide state on the main actor: who is signed in, whether the network is
/// there, and how the last sync went. Every sync goes through `sync()`, so the
/// triggers (foreground, connectivity back, pull-to-refresh, a new write, the
/// pending-retry timer) all report into one place.
@MainActor
@Observable
final class AppModel {
    private(set) var session: Session?
    private(set) var isConnected = true
    private(set) var isConstrained = false
    private(set) var isSyncing = false
    private(set) var lastReport: SyncReport?
    private(set) var lastSyncedAt: Date?

    let container: ModelContainer
    let api: APIClient
    @ObservationIgnored private let sessions: SessionStore
    @ObservationIgnored private let engine: SyncEngine
    @ObservationIgnored private let monitor = NetworkMonitor()
    @ObservationIgnored private var retryTask: Task<Void, Never>?

    init(container: ModelContainer, baseURL: URL, initialSession: Session?,
         persist: @escaping @Sendable (Session?) -> Void,
         transport: @escaping Transport = APIClient.urlSessionTransport()) {
        self.container = container
        self.session = initialSession
        self.sessions = SessionStore(initial: initialSession, persist: persist)
        self.api = APIClient(baseURL: baseURL, sessions: sessions, transport: transport)
        self.engine = SyncEngine(container: container, api: api)
        let meta = try? container.mainContext.fetch(FetchDescriptor<SyncMeta>()).first
        self.lastSyncedAt = meta?.lastPulledAt
    }

    static func live() -> AppModel {
        let container: ModelContainer
        do {
            container = try WerkSchema.container()
        } catch {
            fatalError("Could not open the local database: \(error)")
        }
        return AppModel(container: container, baseURL: APIClient.configuredBaseURL(),
                        initialSession: KeychainStore.load(), persist: { KeychainStore.save($0) })
    }

    var outbox: Outbox { Outbox(context: container.mainContext) }

    /// True when the last attempt could not reach the server, even if the phone has a network.
    var isServerUnreachable: Bool { lastReport?.failure == .offline }

    /// "Offline · updated 10:42", or nil when everything is fine.
    var offlineBanner: String? {
        guard !isConnected || isServerUnreachable else { return nil }
        let prefix = isConnected ? "Can't reach WERK" : "Offline"
        guard let lastSyncedAt else { return "\(prefix) · not updated yet" }
        return "\(prefix) · updated \(lastSyncedAt.formatted(date: .omitted, time: .shortened))"
    }

    // MARK: Lifecycle

    func start() {
        monitor.start { [weak self] status in
            guard let self else { return }
            let cameBack = status.isConnected && !self.isConnected
            self.isConnected = status.isConnected
            self.isConstrained = status.isConstrained
            if cameBack { Task { await self.sync() } }
        }
        // iOS gives no promise a background task will run (apple.md §5), so
        // while the app is open and something is waiting, retry every 15 s.
        retryTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(15))
                guard let self else { return }
                if self.session != nil, (self.lastReport?.stillPending ?? 0) > 0 {
                    await self.sync()
                }
            }
        }
    }

    func sync() async {
        guard session != nil else { return }
        isSyncing = true
        defer { isSyncing = false }
        guard let report = await engine.kick() else { return }
        lastReport = report
        if let finished = report.finishedAt { lastSyncedAt = finished }
        // The server refused the session: ask for sign-in again, but keep the
        // outbox — those ops have no server result yet and must not be lost.
        if report.failure == .unauthorized { await endSession(wipe: false) }
    }

    // MARK: Auth

    func requestCode(phone: String) async throws -> OtpRequestDTO {
        try await api.requestOtp(phone: phone)
    }

    func verify(phone: String, code: String) async throws {
        let pair = try await api.verifyOtp(phone: phone, code: code, role: "worker")
        let next = Session(accessToken: pair.accessToken, refreshToken: pair.refreshToken,
                           userId: pair.user?.id.lowercased() ?? "", phone: pair.user?.phone ?? phone,
                           role: pair.user?.role ?? "worker")
        // Rows left by an expired session belong to whoever owned it. Keep them
        // for the same user; never send them under someone else's account.
        let previous = UserDefaults.standard.string(forKey: Self.lastUserKey)
        if let previous, previous != next.userId { try? await engine.wipe() }
        UserDefaults.standard.set(next.userId, forKey: Self.lastUserKey)
        await sessions.set(next)
        session = next
        await sync()
    }

    /// The user chose to sign out: delete every local row, unsent actions
    /// included (the confirmation dialog says so first).
    func signOut() async {
        await endSession(wipe: true)
    }

    private static let lastUserKey = "werk.lastUserId"

    private func endSession(wipe: Bool) async {
        await sessions.set(nil)
        session = nil
        lastReport = nil
        if wipe {
            lastSyncedAt = nil
            UserDefaults.standard.removeObject(forKey: Self.lastUserKey)
            try? await engine.wipe()
        }
    }
}
