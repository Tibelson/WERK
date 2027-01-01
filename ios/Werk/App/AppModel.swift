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
    /// The clock every card reads for "Tomorrow" and "Upcoming". It moves with
    /// each sync, so also when the app comes back to the front.
    private(set) var now = Date.now

    let container: ModelContainer
    let api: APIClient
    @ObservationIgnored private let sessions: SessionStore
    @ObservationIgnored let engine: SyncEngine
    @ObservationIgnored let push: PushRegistrar
    @ObservationIgnored private let monitor = NetworkMonitor()
    @ObservationIgnored private var retryTask: Task<Void, Never>?

    init(container: ModelContainer, baseURL: URL, initialSession: Session?,
         persist: @escaping @Sendable (Session?) -> Void,
         transport: @escaping Transport = APIClient.urlSessionTransport(),
         push: PushRegistrar = PushRegistrar(provider: NoPushProvider(), memory: UserDefaultsTokenMemory())) {
        self.container = container
        self.session = initialSession
        self.sessions = SessionStore(initial: initialSession, persist: persist)
        self.api = APIClient(baseURL: baseURL, sessions: sessions, transport: transport)
        self.engine = SyncEngine(container: container, api: api)
        self.push = push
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
                        initialSession: KeychainStore.load(), persist: { KeychainStore.save($0) },
                        push: PushRegistrar(provider: APNsTokenProvider.shared, memory: UserDefaultsTokenMemory()))
    }

    var outbox: Outbox { Outbox(context: container.mainContext) }

    var isPoster: Bool { session?.role == "poster" }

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
        if session != nil { Task { await push.register(with: api) } }
    }

    /// Runs to the end even if the caller is cancelled: SwiftUI cancels a
    /// pull-to-refresh when the page redraws, and a cancelled request would
    /// read as "Can't reach WERK".
    func sync() async {
        await Task { await runSync() }.value
    }

    func tick() { now = .now }

    private func runSync() async {
        tick()
        guard let userId = session?.userId else { return }
        isSyncing = true
        defer { isSyncing = false }
        await engine.setUser(userId)
        guard let report = await engine.kick() else { return }
        lastReport = report
        if let finished = report.finishedAt { lastSyncedAt = finished }
        // What sync doesn't carry: the profile (tier changes when an admin
        // acts) and, for a poster, which jobs are theirs.
        if report.failure == nil {
            try? await refreshProfile()
            if isPoster { try? await refreshMyJobs() }
        }
        // The server refused the session: ask for sign-in again, but keep the
        // outbox — those ops have no server result yet and must not be lost.
        if report.failure == .unauthorized { await endSession(wipe: false) }
    }

    // MARK: Auth

    func requestCode(phone: String) async throws -> OtpRequestDTO {
        try await api.requestOtp(phone: phone)
    }

    /// `role` only matters for a new number; an existing account keeps its role.
    func verify(phone: String, code: String, role: String = "worker") async throws {
        let pair = try await api.verifyOtp(phone: phone, code: code, role: role)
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
        if let me = pair.user { storeProfile(me) }
        await sync()
        Task { await push.register(with: api) }
    }

    /// The user chose to sign out: delete every local row, unsent actions
    /// included (the confirmation dialog says so first).
    func signOut() async {
        // Before the token goes: the DELETE needs it.
        await push.unregister(with: api)
        await endSession(wipe: true)
    }

    /// `DELETE /v1/me` (App Store 5.1.1(v), Act 843). Online only: throws
    /// `APIError.offline` without a connection. On 204 every local trace goes:
    /// SwiftData (outbox included), the Keychain session and the remembered
    /// push token. On any error (409 `ACCOUNT_HAS_ACTIVE_WORK` included)
    /// nothing local changes.
    func deleteAccount() async throws {
        guard session != nil else { throw APIError.unauthorized }
        guard isConnected else { throw APIError.offline }
        try await api.deleteMe()
        push.forget()
        await endSession(wipe: true)
    }

    /// What to tell the user when `deleteAccount()` fails.
    static func deleteAccountFailure(_ error: any Error) -> String {
        switch error as? APIError {
        case .offline?:
            return "You're offline. Deleting your account needs a connection. Nothing was deleted."
        case .server(_, "ACCOUNT_HAS_ACTIVE_WORK", let message)?:
            return message ?? "Finish or report your accepted jobs before deleting your account."
        case .unauthorized?:
            return "Sign in again, then delete your account."
        default:
            return "Couldn't delete your account. Nothing was deleted. Try again."
        }
    }

    // MARK: Profile (online; the result is stored in SwiftData)

    var profile: UserProfile? {
        guard let id = session?.userId else { return nil }
        return try? container.mainContext.fetch(FetchDescriptor<UserProfile>(predicate: #Predicate { $0.id == id })).first
    }

    func refreshProfile() async throws {
        storeProfile(try await api.me())
    }

    func updateProfile(_ update: MeUpdateDTO) async throws {
        guard !update.isEmpty else { return }
        storeProfile(try await api.updateMe(update))
    }

    private func storeProfile(_ dto: MeDTO) {
        let context = container.mainContext
        let id = dto.id.lowercased()
        let row = (try? context.fetch(FetchDescriptor<UserProfile>(predicate: #Predicate { $0.id == id })).first)
            ?? {
                let created = UserProfile(id: id, phone: dto.phone, role: dto.role)
                context.insert(created)
                return created
            }()
        row.apply(dto)
        try? context.save()
    }

    /// `POST /v1/verifications`. The tier moves to "ID submitted" on 202.
    func submitVerification(_ form: Multipart) async throws {
        _ = try await api.submitVerification(form)
        if let profile {
            profile.tierRaw = VerificationTier.idSubmitted.rawValue
            try? container.mainContext.save()
        }
    }

    // MARK: Poster (online, with an Idempotency-Key where the contract asks)

    func refreshMyJobs() async throws {
        guard let userId = session?.userId else { return }
        let api = self.api
        let jobs = try await APIClient.allPages { try await api.listJobs(cursor: $0) }
        try await engine.store(jobs: jobs, postedBy: userId)
    }

    func postJob(_ job: JobCreateDTO) async throws -> String {
        guard let userId = session?.userId else { throw APIError.unauthorized }
        let created = try await api.createJob(job)
        try await engine.store(jobs: [created], postedBy: userId)
        return created.id.lowercased()
    }

    /// Open jobs matching a filter, merged into the local list.
    func fetchJobs(matching filter: JobsFilter, now: Date = .now) async throws {
        let api = self.api
        let query = filter.browseQueryItems(now: now)
        let jobs = try await APIClient.allPages(maxPages: 3) { try await api.listJobs(query: query, cursor: $0) }
        try await engine.store(jobs: jobs)
    }

    private static let lastUserKey = "werk.lastUserId"

    private func endSession(wipe: Bool) async {
        await sessions.set(nil)
        session = nil
        lastReport = nil
        await engine.setUser(nil)
        if wipe {
            lastSyncedAt = nil
            UserDefaults.standard.removeObject(forKey: Self.lastUserKey)
            try? await engine.wipe()
        }
    }
}

/// Used where push isn't wired (tests, previews).
struct NoPushProvider: PushTokenProvider {
    func deviceToken() async -> String? { nil }
}
