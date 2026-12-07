import Foundation
import SwiftData

/// Payloads for `POST /v1/sync`, exactly as documented on `SyncOp.payload`.
enum OpPayload {
    struct Apply: Codable, Sendable {
        let job_id: String
        let channel: String
        let message: String?
    }
    struct Complete: Codable, Sendable {
        let agreement_id: String
    }
    struct Paid: Codable, Sendable {
        let agreement_id: String
        let declaration: String
    }
    struct Report: Codable, Sendable {
        let agreement_id: String
        let type: String
        let details: String?
    }
    struct Rate: Codable, Sendable {
        let agreement_id: String
        let stars: Int
        let comment: String?
    }
}

enum PaymentDeclaration: String, Sendable {
    case markedPaid = "marked_paid"
    case confirmedReceived = "confirmed_received"
    case notReceived = "not_received"
}

enum ReportType: String, CaseIterable, Identifiable, Sendable {
    case noShow = "no_show"
    case notPaid = "not_paid"
    case unsafe
    case other

    var id: String { rawValue }

    var label: String {
        switch self {
        case .noShow: "The other person didn't show up"
        case .notPaid: "I wasn't paid"
        case .unsafe: "I felt unsafe"
        case .other: "Something else"
        }
    }
}

enum OutboxError: Error { case invalid }

/// Every user write: insert the local row and the `OutboxOp` in one save,
/// then the caller kicks the SyncEngine (offline-operation skill).
@MainActor
struct Outbox {
    let context: ModelContext

    @discardableResult
    func apply(toJob jobId: String, message: String? = nil) throws -> JobApplication {
        let op = OutboxOp(
            type: "APPLY",
            payload: try JSONEncoder().encode(OpPayload.Apply(job_id: jobId, channel: "ios", message: message)),
            entityId: jobId
        )
        let application = JobApplication(id: op.key, jobId: jobId, syncState: .pending)
        context.insert(application)
        context.insert(op)
        try context.save()
        return application
    }

    func confirmDone(_ agreement: Agreement) throws {
        try enqueue("COMPLETE", OpPayload.Complete(agreement_id: agreement.id), for: agreement)
    }

    func declarePayment(_ declaration: PaymentDeclaration, on agreement: Agreement) throws {
        try enqueue("PAID", OpPayload.Paid(agreement_id: agreement.id, declaration: declaration.rawValue), for: agreement)
    }

    func report(_ type: ReportType, details: String?, on agreement: Agreement) throws {
        let trimmed = details?.trimmingCharacters(in: .whitespacesAndNewlines)
        try enqueue(
            "REPORT",
            OpPayload.Report(agreement_id: agreement.id, type: type.rawValue, details: trimmed?.isEmpty == false ? trimmed : nil),
            for: agreement
        )
    }

    /// 1–5 stars and an optional comment (≤ 500), once both sides confirmed.
    func rate(_ agreement: Agreement, stars: Int, comment: String?) throws {
        guard (1...5).contains(stars) else { throw OutboxError.invalid }
        let trimmed = comment?.trimmingCharacters(in: .whitespacesAndNewlines)
        let text = trimmed.flatMap { $0.isEmpty ? nil : String($0.prefix(500)) }
        agreement.myRatingStars = stars
        try enqueue("RATE", OpPayload.Rate(agreement_id: agreement.id, stars: stars, comment: text), for: agreement)
    }

    /// Removes an application the server rejected, so the worker can see the job as new again.
    func dismiss(_ application: JobApplication) throws {
        guard application.syncState == .failed else { return }
        context.delete(application)
        try context.save()
    }

    private func enqueue(_ type: String, _ payload: some Encodable, for agreement: Agreement) throws {
        agreement.lastRejection = nil
        context.insert(OutboxOp(type: type, payload: try JSONEncoder().encode(payload), entityId: agreement.id))
        try context.save()
    }
}

/// User-facing copy for rejection reasons (offline-operation skill, UX copy).
enum SyncCopy {
    static let pending = "Waiting for network, we'll send it automatically."

    static func reason(_ code: String?) -> String {
        switch code {
        case "JOB_FILLED", "SLOTS_FULL": "This job was filled before your application reached us."
        case "ALREADY_APPLIED": "You had already applied for this job."
        case "NOT_ALLOWED": "You can't do that on this job."
        case "NOT_FOUND": "This job or agreement no longer exists."
        case "NOT_COMPLETED": "Both sides must confirm the job is done first."
        case "REPORT_OPEN": "There is already an open report on this job."
        case "ALREADY_RATED": "You have already rated this job."
        case "VALIDATION_FAILED": "Something in the request wasn't valid."
        default: "The server couldn't accept this (\(code ?? "unknown"))."
        }
    }
}
