import Foundation
import SwiftData
import Testing
@testable import Werk

struct FakeTokenProvider: PushTokenProvider {
    let token: String?
    func deviceToken() async -> String? { token }
}

final class MemoryTokenStore: PushTokenMemory, @unchecked Sendable {
    // Tests only, one task at a time.
    var token: String?
    init(_ token: String? = nil) { self.token = token }
    func load() -> String? { token }
    func save(_ token: String?) { self.token = token }
}

struct PushRegistrarTests {
    let server = TestServer()

    @Test func `a token is registered with PUT and remembered`() async throws {
        await server.on("PUT /v1/me/devices", 204)
        let memory = MemoryTokenStore()
        let registrar = PushRegistrar(provider: FakeTokenProvider(token: "abc123"), memory: memory)
        #expect(await registrar.register(with: server.client()))
        let request = try #require(await server.requests("PUT /v1/me/devices").first)
        #expect(request.jsonBody["platform"] as? String == "ios")
        #expect(request.jsonBody["token"] as? String == "abc123")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer a")
        #expect(memory.token == "abc123")
    }

    @Test func `no token (the simulator without a paid account) sends nothing`() async {
        let registrar = PushRegistrar(provider: FakeTokenProvider(token: nil), memory: MemoryTokenStore())
        #expect(!(await registrar.register(with: server.client())))
        #expect(await server.requests.isEmpty)
    }

    @Test func `sign-out deletes the remembered token`() async throws {
        await server.on("DELETE /v1/me/devices", 204)
        let memory = MemoryTokenStore("abc123")
        await PushRegistrar(provider: FakeTokenProvider(token: nil), memory: memory).unregister(with: server.client())
        let request = try #require(await server.requests("DELETE /v1/me/devices").first)
        #expect(request.jsonBody["token"] as? String == "abc123")
        #expect(memory.token == nil)
    }

    @Test func `offline sign-out still forgets the token`() async {
        await server.onOffline("DELETE /v1/me/devices")
        let memory = MemoryTokenStore("abc123")
        await PushRegistrar(provider: FakeTokenProvider(token: nil), memory: memory).unregister(with: server.client())
        #expect(memory.token == nil)
    }

    @Test func `device tokens are lowercase hex`() {
        #expect(PushRegistrar.hex(Data([0x00, 0x0f, 0xab, 0xff])) == "000fabff")
    }
}

@MainActor
struct ApplicantsModelTests {
    let container: ModelContainer
    let server = TestServer()
    let model: ApplicantsModel

    static let applicants = #"{"items":[{"application_id":"A1","worker_id":"W1","name":"Kofi","status":"pending","verification_tier":"id_verified","rating_avg":4.8,"jobs_completed":12,"applied_at":"2026-12-07T09:00:00.000Z"}],"next_cursor":null}"#

    init() throws {
        container = try WerkSchema.container(inMemory: true)
        let api = server.client(userId: "p1", role: "poster")
        model = ApplicantsModel(jobId: "j1", api: api, engine: SyncEngine(container: container, api: api),
                                context: container.mainContext)
    }

    func applicant() throws -> Applicant {
        try #require(try container.mainContext.fetch(FetchDescriptor<Applicant>()).first)
    }

    @Test func `applicants are cached with lowercase ids and no phone`() async throws {
        await server.on("GET /v1/jobs/j1/applications", 200, Self.applicants)
        await model.load()
        let a = try applicant()
        #expect(a.id == "a1")
        #expect(a.workerId == "w1")
        #expect(a.tier == .idVerified)
        #expect(a.jobsCompleted == 12)
    }

    @Test func `accept sends an Idempotency-Key and stores the agreement`() async throws {
        await server.on("GET /v1/jobs/j1/applications", 200, Self.applicants)
        await server.on("POST /v1/applications/a1/accept", 201, Fixtures.agreement(worker: "w1", poster: "p1"))
        await model.load()
        await model.accept(try applicant())
        let request = try #require(await server.requests("POST /v1/applications/a1/accept").first)
        let key = try #require(request.value(forHTTPHeaderField: "Idempotency-Key"))
        #expect(UUID(uuidString: key) != nil && key == key.lowercased())
        #expect(try applicant().status == "accepted")
        #expect(try container.mainContext.fetchCount(FetchDescriptor<Agreement>()) == 1)
        #expect(model.lastAccepted == 1)
        #expect(model.acceptKeys.isEmpty)
    }

    @Test func `a lost accept is retried with the same key`() async throws {
        await server.on("GET /v1/jobs/j1/applications", 200, Self.applicants)
        await server.onOffline("POST /v1/applications/a1/accept")
        await server.on("POST /v1/applications/a1/accept", 201, Fixtures.agreement(worker: "w1", poster: "p1"))
        await model.load()
        await model.accept(try applicant())
        #expect(model.error?.contains("offline") == true)
        await model.accept(try applicant())
        let keys = await server.requests("POST /v1/applications/a1/accept").map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
        #expect(keys.count == 2)
        #expect(keys[0] == keys[1])
    }

    @Test func `a full job says so and leaves the applicant waiting`() async throws {
        await server.on("GET /v1/jobs/j1/applications", 200, Self.applicants)
        await server.on("POST /v1/applications/a1/accept", 409, #"{"error":{"code":"SLOTS_FULL","message":"Full"}}"#)
        await model.load()
        await model.accept(try applicant())
        #expect(model.error == "All places for this job are filled.")
        #expect(try applicant().status == "pending")
    }

    @Test func `reject stores the server's status`() async throws {
        await server.on("GET /v1/jobs/j1/applications", 200, Self.applicants)
        await server.on("POST /v1/applications/a1/reject", 200, Fixtures.application(id: "a1", worker: "w1", status: "rejected"))
        await model.load()
        await model.reject(try applicant())
        #expect(try applicant().status == "rejected")
    }
}

@MainActor
struct AppModelProfileTests {
    let server = TestServer()
    let app: AppModel

    init() throws {
        let server = self.server
        app = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                       initialSession: Session(accessToken: "a", refreshToken: "r", userId: "u1",
                                               phone: "+233241234567", role: "worker"),
                       persist: { _ in }, transport: { try await server.handle($0) })
    }

    @Test func `GET v1 me is stored as the profile, tier included`() async throws {
        await server.on("GET /v1/me", 200, Fixtures.me)
        try await app.refreshProfile()
        let profile = try #require(app.profile)
        #expect(profile.name == "Ama")
        #expect(profile.tier == .phone)
        #expect(profile.categories == ["retail"])
        #expect(profile.ratingAvg == 4.5)
    }

    @Test func `PATCH v1 me sends only the change and stores the answer`() async throws {
        await server.on("GET /v1/me", 200, Fixtures.me)
        await server.on("PATCH /v1/me", 200, Fixtures.me.replacingOccurrences(of: "\"Adum\"", with: "\"Bantama\""))
        try await app.refreshProfile()
        try await app.updateProfile(MeUpdateDTO(area: "Bantama"))
        let request = try #require(await server.requests("PATCH /v1/me").first)
        #expect(request.jsonBody.keys.sorted() == ["area"])
        #expect(app.profile?.area == "Bantama")
    }

    @Test func `a sent ID moves the tier to under review`() async throws {
        await server.on("GET /v1/me", 200, Fixtures.me)
        await server.on("POST /v1/verifications", 202, #"{"id":"v1","user_id":"u1","id_type":"ghana_card","status":"pending","created_at":"2026-12-07T10:00:00.000Z"}"#)
        try await app.refreshProfile()
        var form = Multipart(boundary: "B")
        form.add("consent", "true")
        try await app.submitVerification(form)
        let request = try #require(await server.requests("POST /v1/verifications").first)
        #expect(request.value(forHTTPHeaderField: "Content-Type") == "multipart/form-data; boundary=B")
        #expect(app.profile?.tier == .idSubmitted)
    }

    @Test func `every page of a poster's jobs is fetched, following the opaque cursor`() async throws {
        let poster = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                              initialSession: Session(accessToken: "a", refreshToken: "r", userId: "p1",
                                                      phone: "+233241234567", role: "poster"),
                              persist: { _ in }, transport: { try await self.server.handle($0) })
        let second = Fixtures.job.replacingOccurrences(of: #""id":"j1""#, with: #""id":"j2""#)
        await server.on("GET /v1/jobs", 200, #"{"items":[\#(Fixtures.job)],"next_cursor":"eyJrIjoxfQ"}"#)
        await server.on("GET /v1/jobs", 200, #"{"items":[\#(second)],"next_cursor":null}"#)
        try await poster.refreshMyJobs()
        let requests = await server.requests("GET /v1/jobs")
        #expect(requests.count == 2)
        #expect(requests.last?.url?.query == "cursor=eyJrIjoxfQ")
        let ids = try poster.container.mainContext.fetch(FetchDescriptor<Job>()).map(\.id).sorted()
        #expect(ids == ["j1", "j2"])
    }

    @Test func `a poster's own jobs come from GET v1 jobs`() async throws {
        let poster = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                              initialSession: Session(accessToken: "a", refreshToken: "r", userId: "p1",
                                                      phone: "+233241234567", role: "poster"),
                              persist: { _ in }, transport: { try await self.server.handle($0) })
        await server.on("GET /v1/jobs", 200, #"{"items":[\#(Fixtures.job)],"next_cursor":null}"#)
        try await poster.refreshMyJobs()
        let jobs = try poster.container.mainContext.fetch(FetchDescriptor<Job>())
        #expect(jobs.map(\.posterId) == ["p1"])
        #expect(poster.isPoster)
    }
}

/// Records what the app writes to the Keychain.
final class PersistedSessions: @unchecked Sendable {
    // Tests only, one task at a time.
    var writes: [Session?] = []
}

/// `DELETE /v1/me` from Profile → Delete Account.
@MainActor
struct DeleteAccountTests {
    let server = TestServer()
    let persisted = PersistedSessions()
    let tokens = MemoryTokenStore("abc123")
    let app: AppModel

    init() throws {
        let server = self.server
        let persisted = self.persisted
        app = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                       initialSession: Session(accessToken: "a", refreshToken: "r", userId: "u1",
                                               phone: "+233241234567", role: "worker"),
                       persist: { persisted.writes.append($0) }, transport: { try await server.handle($0) },
                       push: PushRegistrar(provider: FakeTokenProvider(token: "abc123"), memory: tokens))
    }

    /// A profile, a job and an unsent action, as a signed-in phone would have.
    func seed() async throws {
        await server.on("GET /v1/me", 200, Fixtures.me)
        try await app.refreshProfile()
        let context = app.container.mainContext
        context.insert(Job(id: "j1", title: "Waiter", category: "hospitality", payPesewas: 8000,
                           payUnitRaw: "shift", area: "Adum", startsAt: .now))
        context.insert(OutboxOp(type: "APPLY", payload: Data("{}".utf8), entityId: "j1"))
        try context.save()
    }

    func count<T: PersistentModel>(_ type: T.Type) throws -> Int {
        try ModelContext(app.container).fetchCount(FetchDescriptor<T>())
    }

    @Test func `204 wipes the phone and ends the session`() async throws {
        try await seed()
        await server.on("DELETE /v1/me", 204)
        try await app.deleteAccount()

        let request = try #require(await server.requests("DELETE /v1/me").first)
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer a")
        #expect(app.session == nil)
        #expect(persisted.writes.last == .some(nil)) // Keychain cleared
        #expect(try count(UserProfile.self) == 0)
        #expect(try count(Job.self) == 0)
        #expect(try count(OutboxOp.self) == 0)
        #expect(tokens.token == nil)
        #expect(app.lastSyncedAt == nil)
    }

    @Test func `409 shows the server's reason and keeps everything`() async throws {
        try await seed()
        let message = "Finish or report your accepted jobs before deleting your account."
        await server.on("DELETE /v1/me", 409, #"{"error":{"code":"ACCOUNT_HAS_ACTIVE_WORK","message":"\#(message)"}}"#)

        let error = await #expect(throws: APIError.self) { try await app.deleteAccount() }
        #expect(error == .server(status: 409, code: "ACCOUNT_HAS_ACTIVE_WORK", message: message))
        #expect(AppModel.deleteAccountFailure(try #require(error)) == message)
        #expect(app.session?.userId == "u1")
        #expect(persisted.writes.isEmpty)
        #expect(try count(UserProfile.self) == 1)
        #expect(try count(Job.self) == 1)
        #expect(try count(OutboxOp.self) == 1)
        #expect(tokens.token == "abc123")
    }

    @Test func `offline says a connection is needed and keeps everything`() async throws {
        try await seed()
        await server.onOffline("DELETE /v1/me")

        let error = await #expect(throws: APIError.self) { try await app.deleteAccount() }
        #expect(error == .offline)
        #expect(AppModel.deleteAccountFailure(try #require(error)).contains("needs a connection"))
        #expect(app.session != nil)
        #expect(persisted.writes.isEmpty)
        #expect(try count(OutboxOp.self) == 1)
        #expect(try count(UserProfile.self) == 1)
        #expect(tokens.token == "abc123")
    }
}
