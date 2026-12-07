import Foundation
import SwiftData
import Testing
@testable import Werk

/// A scripted server. Records every request; answers from a queue of handlers.
actor FakeServer {
    typealias Handler = @Sendable (URLRequest) throws -> (Int, String)

    private(set) var requests: [URLRequest] = []
    private var pushHandlers: [Handler] = []
    private var pull: Handler = { _ in (200, #"{"jobs":[],"applications":[],"agreements":[],"next_cursor":"c1","has_more":false}"#) }

    func onPush(_ handler: @escaping Handler) { pushHandlers.append(handler) }
    func onPull(_ handler: @escaping Handler) { pull = handler }

    func handle(_ request: URLRequest) throws -> (Data, URLResponse) {
        requests.append(request)
        let isPush = request.url?.path == "/v1/sync"
        let handler: Handler
        if request.url?.path == "/v1/auth/token/refresh" {
            handler = { _ in (401, #"{"error":{"code":"UNAUTHORIZED","message":"Please sign in again."}}"#) }
        } else if !isPush {
            handler = pull
        } else if pushHandlers.isEmpty {
            handler = { _ in throw URLError(.notConnectedToInternet) }
        } else {
            handler = pushHandlers.removeFirst()
        }
        let (status, body) = try handler(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        return (Data(body.utf8), response)
    }

    var pushes: [URLRequest] { requests.filter { $0.url?.path == "/v1/sync" } }
    var pulls: [URLRequest] { requests.filter { $0.url?.path == "/v1/sync/changes" } }

    /// The op ids in each push body, in order.
    var pushedOpIds: [[String]] {
        pushes.map { request in
            let json = (try? JSONSerialization.jsonObject(with: request.httpBody ?? Data())) as? [String: Any]
            let ops = json?["ops"] as? [[String: Any]] ?? []
            return ops.compactMap { $0["id"] as? String }
        }
    }
}

@MainActor
struct SyncEngineTests {
    let container: ModelContainer
    let server = FakeServer()
    let engine: SyncEngine

    init() throws {
        container = try WerkSchema.container(inMemory: true)
        let session = Session(accessToken: "a", refreshToken: "r", userId: "u1", phone: "+233241234567", role: "worker")
        let server = self.server
        let api = APIClient(baseURL: URL(string: "http://werk.test")!,
                            sessions: SessionStore(initial: session, persist: { _ in }),
                            transport: { try await server.handle($0) })
        engine = SyncEngine(container: container, api: api)
    }

    var context: ModelContext { container.mainContext }

    func applications() throws -> [JobApplication] { try context.fetch(FetchDescriptor<JobApplication>()) }
    func outboxCount() throws -> Int { try context.fetchCount(FetchDescriptor<OutboxOp>()) }

    nonisolated static func applicationOk(_ id: String, jobId: String) -> String {
        #"{"results":[{"id":"\#(id)","status":"ok","entity_type":"application","entity":{"id":"\#(id)","job_id":"\#(jobId)","worker_id":"u1","status":"pending","channel":"ios","agreement_id":null,"created_at":"2026-12-07T10:00:00.000Z"}}]}"#
    }

    /// Mandatory test 3 (rules/testing.md), client half: apply offline,
    /// reconnect, and the server sees one application under one key.
    @Test func `offline apply is kept, then sent once with the same key`() async throws {
        let jobId = "0f8b1a24-6c3e-4f2a-9d17-5b2c8e4a1d33"
        let app = try Outbox(context: context).apply(toJob: jobId)
        let appId = app.id
        #expect(app.syncState == .pending)
        #expect(app.id == app.id.lowercased())

        // Offline: the transport fails.
        let offline = await engine.kick()
        #expect(offline?.failure == .offline)
        #expect(try outboxCount() == 1)
        #expect(try applications().first?.syncState == .pending)

        // Back online.
        await server.onPush { _ in (200, Self.applicationOk(appId, jobId: jobId)) }
        let online = await engine.kick()
        #expect(online?.failure == nil)
        #expect(online?.sent == 1)
        #expect(try outboxCount() == 0)

        let apps = try applications()
        #expect(apps.count == 1)
        #expect(apps.first?.syncState == .synced)
        #expect(apps.first?.id == app.id)

        let sent = await server.pushedOpIds
        #expect(sent == [[app.id], [app.id]])
    }

    /// The server committed but the answer was lost: the retry must reuse the
    /// key so the server replays instead of creating a second application.
    @Test func `a lost response is retried with the same key`() async throws {
        let jobId = "11111111-1111-4111-8111-111111111111"
        let app = try Outbox(context: context).apply(toJob: jobId)
        let appId = app.id
        await server.onPush { _ in throw URLError(.timedOut) }
        await server.onPush { _ in (200, Self.applicationOk(appId, jobId: jobId)) }

        await engine.kick()
        #expect(try outboxCount() == 1)
        await engine.kick()
        #expect(try outboxCount() == 0)
        #expect(await server.pushedOpIds == [[app.id], [app.id]])
        #expect(try applications().count == 1)
    }

    /// A refused session must not cost the user their unsent work.
    @Test func `an unauthorized push keeps the op`() async throws {
        try Outbox(context: context).apply(toJob: "88888888-8888-4888-8888-888888888888")
        await server.onPush { _ in (401, #"{"error":{"code":"UNAUTHORIZED","message":"Please sign in again."}}"#) }
        let report = await engine.kick()
        #expect(report?.failure == .unauthorized)
        #expect(try outboxCount() == 1)
        #expect(try applications().first?.syncState == .pending)
    }

    @Test func `a server error keeps every op`() async throws {
        try Outbox(context: context).apply(toJob: "22222222-2222-4222-8222-222222222222")
        await server.onPush { _ in (500, #"{"error":{"code":"INTERNAL","message":"down"}}"#) }
        let report = await engine.kick()
        #expect(report?.failure == .server("down"))
        #expect(try outboxCount() == 1)
    }

    @Test func `a rejected apply shows why and leaves the outbox`() async throws {
        let appId = try Outbox(context: context).apply(toJob: "33333333-3333-4333-8333-333333333333").id
        await server.onPush { _ in (200, #"{"results":[{"id":"\#(appId)","status":"rejected","reason":"JOB_FILLED"}]}"#) }
        let report = await engine.kick()
        #expect(report?.rejected == 1)
        #expect(try outboxCount() == 0)
        let stored = try #require(try applications().first)
        #expect(stored.syncState == .failed)
        #expect(stored.failureReason == "JOB_FILLED")
        #expect(SyncCopy.reason(stored.failureReason) == "This job was filled before your application reached us.")
    }

    @Test func `an op with no result in the response stays queued`() async throws {
        try Outbox(context: context).apply(toJob: "44444444-4444-4444-8444-444444444444")
        await server.onPush { _ in (200, #"{"results":[]}"#) }
        await engine.kick()
        #expect(try outboxCount() == 1)
    }

    @Test func `pull stores jobs and sends the cursor back`() async throws {
        await server.onPull { request in
            if request.url?.query?.contains("since=c1") == true {
                return (200, #"{"jobs":[],"next_cursor":"c2","has_more":false}"#)
            }
            return (200, #"""
            {"jobs":[{"id":"55555555-5555-4555-8555-555555555555","title":"Weekend waiter","category":"hospitality",
              "pay_amount_pesewas":8000,"pay_unit":"shift","area":"Adum","starts_at":"2026-12-12T08:00:00.000Z",
              "slots":3,"slots_remaining":2,"status":"open","short_code":"J4821","requires_verified_worker":false}],
             "applications":[],"agreements":[],"next_cursor":"c1","has_more":false}
            """#)
        }
        await engine.kick()
        let jobs = try context.fetch(FetchDescriptor<Job>())
        #expect(jobs.count == 1)
        #expect(jobs.first?.payPesewas == 8000)
        #expect(jobs.first?.slotsRemaining == 2)

        await engine.kick()
        let pulls = await server.pulls
        #expect(pulls.count == 2)
        #expect(pulls.last?.url?.query?.contains("since=c1") == true)
        #expect(try context.fetch(FetchDescriptor<Job>()).count == 1)
    }

    @Test func `pulled agreement carries completion state`() async throws {
        await server.onPull { _ in
            (200, #"""
            {"agreements":[{"id":"66666666-6666-4666-8666-666666666666","job_id":"55555555-5555-4555-8555-555555555555",
              "worker_id":"u1","poster_id":"p1","job_title":"Weekend waiter","short_code":"J4821",
              "pay_amount_pesewas":8000,"pay_unit":"shift","starts_at":"2026-12-12T08:00:00.000Z",
              "location_text":"Adum","contact_phone":"+233200000001","accepted_at":"2026-12-07T09:00:00.000Z",
              "completion":{"agreement_id":"66666666-6666-4666-8666-666666666666","worker_confirmed_at":"2026-12-12T12:00:00.000Z",
                "poster_confirmed_at":null,"poster_marked_paid_at":null,"worker_confirmed_paid_at":null,
                "is_complete":false,"has_open_report":false},"can_rate":false}],
             "next_cursor":"c1","has_more":false}
            """#)
        }
        await engine.kick()
        let agreement = try #require(try context.fetch(FetchDescriptor<Agreement>()).first)
        #expect(agreement.workerConfirmedAt != nil)
        #expect(agreement.isComplete == false)
        #expect(agreement.contactPhone == "+233200000001")
    }

    @Test func `confirm done stays pending offline, then updates from the server`() async throws {
        let agreement = Agreement(id: "77777777-7777-4777-8777-777777777777", jobId: "j", workerId: "u1",
                                  jobTitle: "Waiter", payPesewas: 8000, payUnitRaw: "shift",
                                  startsAt: .now, acceptedAt: .now)
        context.insert(agreement)
        try context.save()
        try Outbox(context: context).confirmDone(agreement)

        await engine.kick()
        #expect(try outboxCount() == 1)

        let opId = try #require(try context.fetch(FetchDescriptor<OutboxOp>()).first?.key)
        await server.onPush { _ in
            (200, #"{"results":[{"id":"\#(opId)","status":"ok","entity_type":"completion","entity":{"agreement_id":"77777777-7777-4777-8777-777777777777","worker_confirmed_at":"2026-12-12T12:00:00.000Z","poster_confirmed_at":null,"poster_marked_paid_at":null,"worker_confirmed_paid_at":null,"is_complete":false,"has_open_report":false}}]}"#)
        }
        await engine.kick()
        #expect(try outboxCount() == 0)
        let stored = try #require(try context.fetch(FetchDescriptor<Agreement>()).first)
        #expect(stored.workerConfirmedAt != nil)
    }

    @Test func `the batch carries the documented payload`() throws {
        let op = OutboxOp(type: "APPLY",
                          payload: try JSONEncoder().encode(OpPayload.Apply(job_id: "j1", channel: "ios", message: nil)),
                          entityId: "j1")
        let body = try SyncEngine.encodeBatch([op])
        let json = try #require(try JSONSerialization.jsonObject(with: body) as? [String: Any])
        let first = try #require((json["ops"] as? [[String: Any]])?.first)
        #expect(first["id"] as? String == op.key)
        #expect(first["type"] as? String == "APPLY")
        let payload = try #require(first["payload"] as? [String: Any])
        #expect(payload["job_id"] as? String == "j1")
        #expect(payload["channel"] as? String == "ios")
    }
}
