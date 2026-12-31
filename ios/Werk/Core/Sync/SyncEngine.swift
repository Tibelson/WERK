import Foundation
import SwiftData

/// What one sync pass achieved, for the UI's status line.
struct SyncReport: Sendable, Equatable {
    enum Failure: Sendable, Equatable {
        case offline
        case unauthorized
        case server(String)
    }

    var sent = 0
    var rejected = 0
    var pulled = 0
    var stillPending = 0
    var failure: Failure?
    var finishedAt: Date?
}

/// Pushes the outbox to `POST /v1/sync` and pulls `GET /v1/sync/changes`.
///
/// An actor with its own `ModelContext`, so network work and the writes it
/// produces stay off the main actor; views see the result through @Query once
/// this context saves. Rules (rules/sync-offline.md):
/// - every op carries its own UUID, reused on every retry;
/// - an op leaves the outbox only when the server returned a result for it;
/// - a transport failure or 5xx keeps every op for the next pass.
actor SyncEngine: ModelActor {
    nonisolated let modelContainer: ModelContainer
    nonisolated let modelExecutor: any ModelExecutor
    private let api: APIClient
    private let pageLimit: Int

    private var running = false
    private var rerun = false
    /// Whose phone this is: decides which alerts a pulled change produces.
    private var userId: String?

    func setUser(_ id: String?) { userId = id?.lowercased() }

    init(container: ModelContainer, api: APIClient, pageLimit: Int = 100) {
        self.modelContainer = container
        self.modelExecutor = DefaultSerialModelExecutor(modelContext: ModelContext(container))
        self.api = api
        self.pageLimit = pageLimit
    }

    /// Push then pull. Safe to call from anywhere, any number of times: a kick
    /// that arrives mid-pass schedules exactly one more pass and returns nil.
    @discardableResult
    func kick() async -> SyncReport? {
        if running {
            rerun = true
            return nil
        }
        running = true
        defer { running = false }
        var report = SyncReport()
        repeat {
            rerun = false
            report = await pass()
        } while rerun && report.failure == nil
        return report
    }

    private func pass() async -> SyncReport {
        var report = SyncReport()
        do {
            try await push(into: &report)
            try await pull(into: &report)
            report.finishedAt = .now
        } catch let error as APIError {
            switch error {
            case .offline: report.failure = .offline
            case .unauthorized: report.failure = .unauthorized
            case let .server(status, code, message): report.failure = .server(message ?? code ?? "HTTP \(status)")
            case .decoding: report.failure = .server("Unexpected response from the server")
            }
        } catch {
            report.failure = .server(error.localizedDescription)
        }
        report.stillPending = (try? modelContext.fetchCount(FetchDescriptor<OutboxOp>())) ?? 0
        return report
    }

    // MARK: Push

    private func push(into report: inout SyncReport) async throws {
        while true {
            var descriptor = FetchDescriptor<OutboxOp>(sortBy: [SortDescriptor(\.createdAt)])
            descriptor.fetchLimit = 50 // the server's batch maximum
            let ops = try modelContext.fetch(descriptor)
            guard !ops.isEmpty else { return }

            let body = try Self.encodeBatch(ops)
            for op in ops { op.attempts += 1 }
            try modelContext.save()

            let response: SyncPushResponseDTO
            do {
                response = try await api.pushOps(body: body)
            } catch {
                for op in ops { op.lastError = String(describing: error) }
                try modelContext.save()
                throw error
            }

            let byId = Dictionary(response.results.map { ($0.id.lowercased(), $0) }, uniquingKeysWith: { a, _ in a })
            var answered = 0
            for op in ops {
                // No result for this op: keep it, never drop it silently.
                guard let result = byId[op.key] else { continue }
                if result.status == "ok" {
                    try applyOk(result, for: op)
                    report.sent += 1
                } else {
                    try applyRejected(result, for: op)
                    report.rejected += 1
                }
                modelContext.delete(op)
                answered += 1
            }
            try modelContext.save()
            // If the server answered none of them, stop rather than spin.
            if answered == 0 { return }
        }
    }

    static func encodeBatch(_ ops: [OutboxOp]) throws -> Data {
        let items: [[String: Any]] = try ops.map { op in
            [
                "id": op.key,
                "type": op.type,
                "created_at": WireFormat.timestamp(op.createdAt),
                "payload": try JSONSerialization.jsonObject(with: op.payload),
            ]
        }
        return try JSONSerialization.data(withJSONObject: ["ops": items])
    }

    private func applyOk(_ result: SyncResultDTO, for op: OutboxOp) throws {
        switch result.entity {
        case .application(let dto):
            upsert(dto)
        case .completion(let dto):
            if let agreement = try agreement(op.entityId) {
                apply(dto, to: agreement)
                agreement.lastRejection = nil
            }
        case .report:
            if let agreement = try agreement(op.entityId) {
                agreement.hasOpenReport = true
                agreement.lastRejection = nil
            }
        case .rating(let dto):
            if let agreement = try agreement(op.entityId) {
                agreement.myRatingStars = dto.stars
                agreement.lastRejection = nil
            }
        case .other, nil:
            if op.type == "APPLY", let app = try application(op.key) { app.syncState = .synced }
        }
    }

    private func applyRejected(_ result: SyncResultDTO, for op: OutboxOp) throws {
        if op.type == "APPLY" {
            if let app = try application(op.key) {
                app.syncState = .failed
                app.failureReason = result.reason
                addAlert("failed:\(op.key)", .rejected, "Application not sent", SyncCopy.reason(result.reason),
                         target: op.entityId, at: .now)
            }
        } else if let agreement = try agreement(op.entityId) {
            // A rating the server already has counts as rated; any other
            // refusal frees the Rate button so the user can try again.
            if op.type == "RATE" {
                if result.reason == "ALREADY_RATED" { return }
                agreement.myRatingStars = nil
            }
            agreement.lastRejection = result.reason ?? "REJECTED"
        }
    }

    // MARK: Pull

    private func pull(into report: inout SyncReport) async throws {
        let meta = try syncMeta()
        for _ in 0..<50 { // a hard stop, in case a server bug never clears has_more
            let page = try await api.pullChanges(since: meta.cursor, limit: pageLimit)
            let jobs: [JobDTO] = page.jobs ?? []
            let applications: [ApplicationDTO] = page.applications ?? []
            let agreements: [AgreementDTO] = page.agreements ?? []
            for dto in jobs { upsert(dto) }
            for dto in applications { upsert(dto) }
            for dto in agreements { upsert(dto) }
            report.pulled += jobs.count + applications.count + agreements.count
            meta.cursor = page.nextCursor
            meta.lastPulledAt = .now
            try modelContext.save()
            if !page.hasMore { return }
        }
    }

    private func syncMeta() throws -> SyncMeta {
        if let existing = try modelContext.fetch(FetchDescriptor<SyncMeta>()).first { return existing }
        let meta = SyncMeta()
        modelContext.insert(meta)
        return meta
    }

    // MARK: Upserts

    private func upsert(_ dto: JobDTO, partial: Bool = false) {
        let id = dto.id.lowercased()
        let job: Job
        if let existing = try? fetchOne(#Predicate<Job> { $0.id == id }) {
            job = existing
        } else {
            job = Job(id: id, title: dto.title, category: dto.category, payPesewas: dto.payAmountPesewas,
                      payUnitRaw: dto.payUnit, area: dto.area, startsAt: dto.startsAt)
            modelContext.insert(job)
        }
        job.title = dto.title
        job.category = dto.category
        job.payPesewas = dto.payAmountPesewas
        job.payUnitRaw = dto.payUnit
        job.area = dto.area
        job.startsAt = dto.startsAt
        if let slots = dto.slots { job.slots = slots }
        if let remaining = dto.slotsRemaining { job.slotsRemaining = remaining }
        if let status = dto.status { job.status = status }
        if let code = dto.shortCode { job.shortCode = code }
        if !partial {
            job.jobDescription = dto.description
            job.landmark = dto.landmark
            job.durationMinutes = dto.durationMinutes
            job.requirements = dto.requirements
            job.requiresVerifiedWorker = dto.requiresVerifiedWorker ?? false
        }
        if let poster = dto.poster {
            job.posterName = poster.displayName
            job.posterVerified = poster.verified ?? false
            if let id = poster.id, id.lowercased() == userId { job.posterId = userId }
        } else if let verified = dto.posterVerified {
            job.posterVerified = verified
        }
    }

    private func upsert(_ dto: ApplicationDTO) {
        let id = dto.id.lowercased()
        let app: JobApplication
        if let existing = try? fetchOne(#Predicate<JobApplication> { $0.id == id }) {
            app = existing
        } else {
            app = JobApplication(id: id, jobId: dto.jobId.lowercased(), syncState: .synced, createdAt: dto.createdAt)
            modelContext.insert(app)
        }
        app.status = dto.status
        app.agreementId = dto.agreementId?.lowercased()
        if let worker = dto.workerId { app.workerId = worker.lowercased() }
        app.syncState = .synced
        app.failureReason = nil
        deriveAlert(for: app)
    }

    // MARK: Alerts (derived locally, no endpoint)

    private func title(ofJob id: String) -> String {
        ((try? fetchOne(#Predicate<Job> { $0.id == id })) ?? nil)?.title ?? "a job"
    }

    private func addAlert(_ id: String, _ kind: AlertKind, _ title: String, _ detail: String, target: String, at date: Date) {
        let existing = (try? fetchOne(#Predicate<AlertItem> { $0.id == id })) ?? nil
        guard existing == nil else { return }
        modelContext.insert(AlertItem(id: id, kind: kind, title: title, detail: detail, targetId: target, createdAt: date))
    }

    private func deriveAlert(for app: JobApplication) {
        guard let me = userId else { return }
        let job = title(ofJob: app.jobId)
        if app.workerId == me || app.workerId == nil {
            switch app.status {
            case "accepted":
                addAlert("accepted:\(app.id)", .accepted, "You got the job", "The poster accepted you for \(job).",
                         target: app.agreementId ?? app.jobId, at: .now)
            case "rejected":
                addAlert("rejected:\(app.id)", .rejected, "Not selected", "The poster chose someone else for \(job).",
                         target: app.jobId, at: .now)
            default: break
            }
        } else if app.status == "pending" {
            addAlert("applicant:\(app.id)", .newApplicant, "New applicant", "Someone applied for \(job).",
                     target: app.jobId, at: app.createdAt)
        }
    }

    private func deriveAlerts(for a: Agreement) {
        guard let me = userId else { return }
        let iAmWorker = a.workerId == me
        if let at = iAmWorker ? a.posterConfirmedAt : a.workerConfirmedAt {
            let both = a.workerConfirmedAt != nil && a.posterConfirmedAt != nil
            addAlert("confirmed:\(a.id)", .otherConfirmed,
                     iAmWorker ? "Poster confirmed the job is done" : "Worker confirmed the job is done",
                     both ? "\(a.jobTitle) is complete. You can rate it now." : "Confirm \(a.jobTitle) too, to complete it.",
                     target: a.id, at: at)
        }
        if iAmWorker, let at = a.posterMarkedPaidAt {
            addAlert("paid:\(a.id)", .markedPaid, "Marked as paid",
                     "The poster says they paid you for \(a.jobTitle). Confirm if you received it.", target: a.id, at: at)
        }
        if !iAmWorker, let at = a.workerConfirmedPaidAt {
            addAlert("received:\(a.id)", .paymentReceived, "Payment confirmed",
                     "The worker confirmed they received payment for \(a.jobTitle).", target: a.id, at: at)
        }
    }

    private func upsert(_ dto: AgreementDTO) {
        let id = dto.id.lowercased()
        let agreement: Agreement
        if let existing = try? fetchOne(#Predicate<Agreement> { $0.id == id }) {
            agreement = existing
        } else {
            agreement = Agreement(id: id, jobId: dto.jobId.lowercased(), workerId: dto.workerId.lowercased(),
                                  jobTitle: dto.jobTitle ?? "Job", payPesewas: dto.payAmountPesewas,
                                  payUnitRaw: dto.payUnit, startsAt: dto.startsAt, acceptedAt: dto.acceptedAt)
            modelContext.insert(agreement)
        }
        agreement.posterId = dto.posterId?.lowercased()
        agreement.jobTitle = dto.jobTitle ?? agreement.jobTitle
        agreement.shortCode = dto.shortCode
        agreement.payPesewas = dto.payAmountPesewas
        agreement.payUnitRaw = dto.payUnit
        agreement.startsAt = dto.startsAt
        agreement.durationMinutes = dto.durationMinutes
        agreement.locationText = dto.locationText
        agreement.contactPhone = dto.contactPhone
        agreement.acceptedAt = dto.acceptedAt
        agreement.canRate = dto.canRate ?? false
        if let completion = dto.completion { apply(completion, to: agreement) }
        deriveAlerts(for: agreement)
    }

    /// Stores an agreement the poster just created by accepting (online).
    func store(agreement dto: AgreementDTO) throws {
        upsert(dto)
        try modelContext.save()
    }

    /// Stores jobs from `GET /v1/jobs` or `POST /v1/jobs`. Compact rows leave
    /// the fields they don't carry alone. `postedBy` marks the poster's own.
    func store(jobs dtos: [JobDTO], postedBy posterId: String? = nil) throws {
        for dto in dtos {
            upsert(dto, partial: dto.status == nil)
            let id = dto.id.lowercased()
            if let posterId, let job = try fetchOne(#Predicate<Job> { $0.id == id }) {
                job.posterId = posterId.lowercased()
            }
        }
        try modelContext.save()
    }

    private func apply(_ c: CompletionDTO, to agreement: Agreement) {
        agreement.workerConfirmedAt = c.workerConfirmedAt
        agreement.posterConfirmedAt = c.posterConfirmedAt
        agreement.posterMarkedPaidAt = c.posterMarkedPaidAt
        agreement.workerConfirmedPaidAt = c.workerConfirmedPaidAt
        agreement.isComplete = c.isComplete ?? (c.workerConfirmedAt != nil && c.posterConfirmedAt != nil)
        agreement.hasOpenReport = c.hasOpenReport ?? false
    }

    // MARK: Lookups

    private func fetchOne<T: PersistentModel>(_ predicate: Predicate<T>) throws -> T? {
        var descriptor = FetchDescriptor<T>(predicate: predicate)
        descriptor.fetchLimit = 1
        return try modelContext.fetch(descriptor).first
    }

    private func application(_ id: String) throws -> JobApplication? {
        try fetchOne(#Predicate<JobApplication> { $0.id == id })
    }

    private func agreement(_ id: String) throws -> Agreement? {
        try fetchOne(#Predicate<Agreement> { $0.id == id })
    }

    /// Deletes every local row, for sign-out (the next user must not see them).
    func wipe() throws {
        try modelContext.delete(model: OutboxOp.self)
        try modelContext.delete(model: JobApplication.self)
        try modelContext.delete(model: Agreement.self)
        try modelContext.delete(model: Job.self)
        try modelContext.delete(model: SyncMeta.self)
        try modelContext.delete(model: UserProfile.self)
        try modelContext.delete(model: AlertItem.self)
        try modelContext.delete(model: JobDraft.self)
        try modelContext.delete(model: Applicant.self)
        try modelContext.save()
    }
}
