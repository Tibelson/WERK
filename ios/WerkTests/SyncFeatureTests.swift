import Foundation
import SwiftData
import Testing
@testable import Werk

/// RATE through the outbox, alerts derived from pulls, and poster jobs.
@MainActor
struct SyncFeatureTests {
    let container: ModelContainer
    let server = TestServer()
    let engine: SyncEngine

    init() throws {
        container = try WerkSchema.container(inMemory: true)
        engine = SyncEngine(container: container, api: server.client())
    }

    var context: ModelContext { container.mainContext }

    func pulled(_ body: String) async {
        await server.on("GET /v1/sync/changes", 200, body)
    }

    func alerts() throws -> [AlertItem] {
        try context.fetch(FetchDescriptor<AlertItem>(sortBy: [SortDescriptor(\.id)]))
    }

    func agreement() throws -> Agreement {
        try #require(try context.fetch(FetchDescriptor<Agreement>()).first)
    }

    // MARK: Ratings

    func completedAgreement() async throws -> Agreement {
        await engine.setUser("u1")
        await pulled(Fixtures.changes(agreements: [Fixtures.agreement(
            posterConfirmed: "2026-12-12T16:00:00.000Z", workerConfirmed: "2026-12-12T15:00:00.000Z", canRate: true)]))
        await engine.kick()
        return try agreement()
    }

    @Test func `a rating is queued as a RATE op with the contract's payload`() async throws {
        let a = try await completedAgreement()
        try Outbox(context: context).rate(a, stars: 4, comment: "  Great work  ")
        #expect(a.myRatingStars == 4)
        let op = try #require(try context.fetch(FetchDescriptor<OutboxOp>()).first)
        #expect(op.type == "RATE")
        let payload = try JSONSerialization.jsonObject(with: op.payload) as? [String: Any]
        #expect(payload?["agreement_id"] as? String == "ag1")
        #expect(payload?["stars"] as? Int == 4)
        #expect(payload?["comment"] as? String == "Great work")
    }

    @Test func `stars outside 1 to 5 are refused on the phone`() async throws {
        let a = try await completedAgreement()
        #expect(throws: OutboxError.self) { try Outbox(context: context).rate(a, stars: 6, comment: nil) }
        #expect(a.myRatingStars == nil)
    }

    @Test func `the server's rating entity clears the op`() async throws {
        let a = try await completedAgreement()
        try Outbox(context: context).rate(a, stars: 5, comment: nil)
        let key = try #require(try context.fetch(FetchDescriptor<OutboxOp>()).first).key
        await server.on("POST /v1/sync", 200, #"{"results":[{"id":"\#(key)","status":"ok","entity_type":"rating","entity":{"agreement_id":"ag1","rater_id":"u1","ratee_id":"p1","stars":5}}]}"#)
        await engine.kick()
        #expect(try context.fetchCount(FetchDescriptor<OutboxOp>()) == 0)
        #expect(try agreement().myRatingStars == 5)
        #expect(try agreement().lastRejection == nil)
    }

    @Test(arguments: [("ALREADY_RATED", 3 as Int?, nil as String?), ("NOT_COMPLETED", nil as Int?, "NOT_COMPLETED" as String?)])
    func `a refused rating is handled by reason`(reason: String, stars: Int?, rejection: String?) async throws {
        let a = try await completedAgreement()
        try Outbox(context: context).rate(a, stars: 3, comment: nil)
        let key = try #require(try context.fetch(FetchDescriptor<OutboxOp>()).first).key
        await server.on("POST /v1/sync", 200, #"{"results":[{"id":"\#(key)","status":"rejected","reason":"\#(reason)"}]}"#)
        await engine.kick()
        #expect(try agreement().myRatingStars == stars)
        #expect(try agreement().lastRejection == rejection)
    }

    // MARK: Alerts

    @Test func `an accepted application makes one alert, however often it is pulled`() async throws {
        await engine.setUser("u1")
        await pulled(Fixtures.changes(jobs: [Fixtures.job], applications: [Fixtures.application(id: "a1", status: "accepted")]))
        await engine.kick()
        await engine.kick()
        let list = try alerts()
        #expect(list.map(\.id) == ["accepted:a1"])
        #expect(list.first?.detail == "The poster accepted you for Weekend waiter.")
        #expect(list.first?.isRead == false)
    }

    @Test func `a pending application of mine makes no alert, a rejection does`() async throws {
        await engine.setUser("u1")
        await pulled(Fixtures.changes(applications: [Fixtures.application(id: "a1", status: "pending"),
                                                     Fixtures.application(id: "a2", job: "j2", status: "rejected")]))
        await engine.kick()
        #expect(try alerts().map(\.kind) == [.rejected])
    }

    @Test func `the worker hears that the poster confirmed and marked paid`() async throws {
        await engine.setUser("u1")
        await pulled(Fixtures.changes(agreements: [Fixtures.agreement(
            posterConfirmed: "2026-12-12T16:00:00.000Z", markedPaid: "2026-12-12T17:00:00.000Z")]))
        await engine.kick()
        let list = try alerts()
        #expect(list.map(\.id) == ["confirmed:ag1", "paid:ag1"])
        #expect(list.first?.title == "Poster confirmed the job is done")
        #expect(list.first?.targetId == "ag1")
    }

    @Test func `the poster hears about new applicants, not about their own confirmations`() async throws {
        await engine.setUser("p1")
        await pulled(Fixtures.changes(
            applications: [Fixtures.application(id: "a9", worker: "w2", status: "pending")],
            agreements: [Fixtures.agreement(worker: "w2", poster: "p1", posterConfirmed: "2026-12-12T16:00:00.000Z")]))
        await engine.kick()
        #expect(try alerts().map(\.id) == ["applicant:a9"])
    }

    @Test func `without a signed-in user nothing is derived`() async throws {
        await pulled(Fixtures.changes(applications: [Fixtures.application(id: "a1", status: "accepted")]))
        await engine.kick()
        #expect(try alerts().isEmpty)
    }

    @Test func `wipe removes alerts, profile, drafts and applicants`() async throws {
        context.insert(AlertItem(id: "x", kind: .accepted, title: "t", detail: "d", targetId: "j", createdAt: .now))
        context.insert(UserProfile(id: "u1", phone: "+233241234567", role: "worker"))
        context.insert(JobDraft(startsAt: .now))
        try context.save()
        try await engine.wipe()
        #expect(try context.fetchCount(FetchDescriptor<AlertItem>()) == 0)
        #expect(try context.fetchCount(FetchDescriptor<UserProfile>()) == 0)
        #expect(try context.fetchCount(FetchDescriptor<JobDraft>()) == 0)
    }

    // MARK: Poster jobs

    @Test func `jobs from GET v1 jobs are marked as the poster's, and compact rows keep details`() async throws {
        await pulled(Fixtures.changes(jobs: [Fixtures.job]))
        let report = await engine.kick()
        #expect(report?.failure == nil)
        #expect(try context.fetch(FetchDescriptor<Job>()).first?.jobDescription == "Serve tables")
        let compact = try WireFormat.decoder().decode(JobDTO.self, from: Data(
            #"{"id":"J1","title":"Weekend waiter","category":"hospitality","pay_amount_pesewas":9000,"pay_unit":"shift","area":"Adum","starts_at":"2026-12-12T08:00:00.000Z","slots_remaining":1}"#.utf8))
        #expect(compact.status == nil)
        try await engine.store(jobs: [compact], postedBy: "P1")
        #expect(try context.fetchCount(FetchDescriptor<Job>()) == 1)
        let job = try #require(try context.fetch(FetchDescriptor<Job>()).first)
        #expect(job.posterId == "p1")
        #expect(job.payPesewas == 9000)
        #expect(job.slotsRemaining == 1)
        #expect(job.jobDescription == "Serve tables") // a compact row doesn't wipe it
        #expect(job.status == "open")
    }
}
