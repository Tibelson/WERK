import Foundation
import SwiftData

// SwiftData is the source of truth for every screen (apple.md §5). The API
// client never hands data to a view; the SyncEngine writes it here and views
// observe it with @Query. Ids are the server's UUIDs, always lowercase.

@Model
final class Job {
    @Attribute(.unique) var id: String
    var title: String
    var category: String
    var jobDescription: String?
    var payPesewas: Int
    var payUnitRaw: String
    var area: String
    var landmark: String?
    var startsAt: Date
    var durationMinutes: Int?
    var slots: Int
    var slotsRemaining: Int
    var requirements: String?
    var requiresVerifiedWorker: Bool
    var status: String
    var shortCode: String?
    var posterName: String?
    var posterVerified: Bool
    /// Set when the signed-in poster owns this job (sync rows don't carry
    /// `poster.id`, so it comes from `GET /v1/jobs` or from posting it here).
    var posterId: String?

    init(id: String, title: String, category: String, payPesewas: Int, payUnitRaw: String,
         area: String, startsAt: Date, slots: Int = 1, slotsRemaining: Int = 1, status: String = "open") {
        self.id = id
        self.title = title
        self.category = category
        self.payPesewas = payPesewas
        self.payUnitRaw = payUnitRaw
        self.area = area
        self.startsAt = startsAt
        self.slots = slots
        self.slotsRemaining = slotsRemaining
        self.requiresVerifiedWorker = false
        self.status = status
        self.posterVerified = false
    }

    var payUnit: PayUnit? { PayUnit(rawValue: payUnitRaw) }
}

/// Where a locally-made change is on its way to the server.
enum SyncState: String, Sendable {
    /// In the outbox, not yet answered by the server.
    case pending
    /// The server has it.
    case synced
    /// The server answered "rejected"; `failureReason` says why.
    case failed
}

@Model
final class JobApplication {
    /// For an application made on this phone, the outbox op's UUID — the
    /// server keeps it as the application id (rules/sync-offline.md).
    @Attribute(.unique) var id: String
    var jobId: String
    /// Nil for rows made on this phone before the server answered.
    var workerId: String?
    /// Server status: pending | accepted | rejected | withdrawn.
    var status: String
    var syncStateRaw: String
    var failureReason: String?
    var agreementId: String?
    var createdAt: Date

    init(id: String, jobId: String, status: String = "pending", syncState: SyncState, createdAt: Date = .now) {
        self.id = id
        self.jobId = jobId
        self.status = status
        self.syncStateRaw = syncState.rawValue
        self.createdAt = createdAt
    }

    var syncState: SyncState {
        get { SyncState(rawValue: syncStateRaw) ?? .synced }
        set { syncStateRaw = newValue.rawValue }
    }
}

@Model
final class Agreement {
    @Attribute(.unique) var id: String
    var jobId: String
    var workerId: String
    var posterId: String?
    var jobTitle: String
    var shortCode: String?
    var payPesewas: Int
    var payUnitRaw: String
    var startsAt: Date
    var durationMinutes: Int?
    var locationText: String?
    var contactPhone: String?
    var acceptedAt: Date
    var workerConfirmedAt: Date?
    var posterConfirmedAt: Date?
    var posterMarkedPaidAt: Date?
    var workerConfirmedPaidAt: Date?
    var isComplete: Bool
    var hasOpenReport: Bool
    var canRate: Bool
    /// Why the last op on this agreement was rejected, shown until the next success.
    var lastRejection: String?
    /// The stars this user gave (queued or sent). The server's `can_rate`
    /// doesn't drop after rating, so this is what hides the Rate button.
    var myRatingStars: Int?

    init(id: String, jobId: String, workerId: String, jobTitle: String, payPesewas: Int,
         payUnitRaw: String, startsAt: Date, acceptedAt: Date) {
        self.id = id
        self.jobId = jobId
        self.workerId = workerId
        self.jobTitle = jobTitle
        self.payPesewas = payPesewas
        self.payUnitRaw = payUnitRaw
        self.startsAt = startsAt
        self.acceptedAt = acceptedAt
        self.isComplete = false
        self.hasOpenReport = false
        self.canRate = false
    }

    var payUnit: PayUnit? { PayUnit(rawValue: payUnitRaw) }
}

/// A write waiting for the server. Never deleted without a server result.
@Model
final class OutboxOp {
    /// The idempotency key sent to `POST /v1/sync`.
    @Attribute(.unique) var id: UUID
    /// APPLY | COMPLETE | PAID | REPORT | RATE
    var type: String
    /// JSON payload, shape per `SyncOp.payload` in openapi.yaml.
    var payload: Data
    var createdAt: Date
    var attempts: Int
    /// The job (APPLY) or agreement (others) this op belongs to, so screens can show "Pending".
    var entityId: String
    var lastError: String?

    init(id: UUID = UUID(), type: String, payload: Data, entityId: String, createdAt: Date = .now) {
        self.id = id
        self.type = type
        self.payload = payload
        self.entityId = entityId
        self.createdAt = createdAt
        self.attempts = 0
    }

    /// Lowercase, the form Postgres returns ids in.
    var key: String { id.uuidString.lowercased() }
}

/// The pull cursor. Opaque: stored and sent back, never parsed.
@Model
final class SyncMeta {
    @Attribute(.unique) var key: String
    var cursor: String?
    var lastPulledAt: Date?

    init(key: String = "main") {
        self.key = key
    }
}

/// The signed-in user, from `GET /v1/me`. One row.
@Model
final class UserProfile {
    @Attribute(.unique) var id: String
    var phone: String
    var name: String?
    var role: String
    /// phone | id_submitted | id_verified
    var tierRaw: String
    var area: String?
    var categories: [String]
    var bio: String?
    var ratingAvg: Double?
    var jobsCompleted: Int
    var updatedAt: Date

    init(id: String, phone: String, role: String) {
        self.id = id
        self.phone = phone
        self.role = role
        self.tierRaw = VerificationTier.phone.rawValue
        self.categories = []
        self.jobsCompleted = 0
        self.updatedAt = .now
    }

    var tier: VerificationTier { VerificationTier(rawValue: tierRaw) ?? .phone }

    func apply(_ dto: MeDTO) {
        phone = dto.phone
        name = dto.name
        role = dto.role
        if let tier = dto.verificationTier { tierRaw = tier }
        // Absent means "not sent", not "empty": keep what we have.
        if let area = dto.area { self.area = area }
        if let categories = dto.categories { self.categories = categories }
        if dto.bio != nil || dto.categories != nil { bio = dto.bio }
        ratingAvg = dto.ratingAvg
        jobsCompleted = dto.jobsCompleted ?? jobsCompleted
        updatedAt = .now
    }
}

enum VerificationTier: String, Sendable {
    case phone
    case idSubmitted = "id_submitted"
    case idVerified = "id_verified"
}

/// One entry in the Alerts tab. Derived on this phone from what sync pulls
/// (no notifications endpoint). The id is deterministic, e.g.
/// `accepted:<application id>`, so pulling the same change twice adds nothing.
@Model
final class AlertItem {
    @Attribute(.unique) var id: String
    var kindRaw: String
    var title: String
    var detail: String
    /// The agreement (or job, for applicants) to open.
    var targetId: String
    var createdAt: Date
    var isRead: Bool

    init(id: String, kind: AlertKind, title: String, detail: String, targetId: String, createdAt: Date) {
        self.id = id
        self.kindRaw = kind.rawValue
        self.title = title
        self.detail = detail
        self.targetId = targetId
        self.createdAt = createdAt
        self.isRead = false
    }

    var kind: AlertKind { AlertKind(rawValue: kindRaw) ?? .accepted }
}

enum AlertKind: String, Sendable, CaseIterable {
    case accepted, rejected, otherConfirmed, markedPaid, paymentReceived, newApplicant
}

/// The poster's unfinished job form, saved on every change (apple.md §4).
@Model
final class JobDraft {
    @Attribute(.unique) var key: String
    var title: String
    var category: String
    var jobDescription: String
    var payText: String
    var payUnitRaw: String
    var area: String
    var landmark: String
    var startsAt: Date
    var durationMinutes: Int
    var slots: Int
    var requirements: String
    var requiresVerifiedWorker: Bool

    init(key: String = "main", startsAt: Date) {
        self.key = key
        self.title = ""
        self.category = JobCategory.hospitality.rawValue
        self.jobDescription = ""
        self.payText = ""
        self.payUnitRaw = PayUnit.shift.rawValue
        self.area = ""
        self.landmark = ""
        self.startsAt = startsAt
        self.durationMinutes = 240
        self.slots = 1
        self.requirements = ""
        self.requiresVerifiedWorker = false
    }
}

/// An applicant to one of the poster's jobs, cached from
/// `GET /v1/jobs/{id}/applications` so the list still shows offline.
@Model
final class Applicant {
    /// The application id.
    @Attribute(.unique) var id: String
    var jobId: String
    var workerId: String
    var name: String
    var status: String
    var tierRaw: String
    var ratingAvg: Double?
    var jobsCompleted: Int
    var message: String?
    var appliedAt: Date

    init(dto: ApplicantDTO, jobId: String) {
        self.id = dto.applicationId.lowercased()
        self.jobId = jobId
        self.workerId = dto.workerId.lowercased()
        self.name = dto.name ?? "Worker"
        self.status = dto.status
        self.tierRaw = dto.verificationTier
        self.ratingAvg = dto.ratingAvg
        self.jobsCompleted = dto.jobsCompleted
        self.message = dto.message
        self.appliedAt = dto.appliedAt ?? .now
    }

    func apply(_ dto: ApplicantDTO) {
        name = dto.name ?? name
        status = dto.status
        tierRaw = dto.verificationTier
        ratingAvg = dto.ratingAvg
        jobsCompleted = dto.jobsCompleted
        message = dto.message
    }

    var tier: VerificationTier { VerificationTier(rawValue: tierRaw) ?? .phone }
}

/// `Category` in openapi.yaml.
enum JobCategory: String, CaseIterable, Identifiable, Sendable {
    case hospitality, events, retail, cleaning, moving, errands, stocktaking, other
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
}

enum WerkSchema {
    static let models: [any PersistentModel.Type] = [
        Job.self, JobApplication.self, Agreement.self, OutboxOp.self, SyncMeta.self,
        UserProfile.self, AlertItem.self, JobDraft.self, Applicant.self,
    ]

    static func container(inMemory: Bool = false) throws -> ModelContainer {
        if !inMemory {
            // On a fresh install this folder doesn't exist yet; Core Data logs a
            // wall of errors before creating it itself, so create it first.
            try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
        }
        let config = ModelConfiguration(isStoredInMemoryOnly: inMemory)
        return try ModelContainer(for: Schema(models), configurations: config)
    }
}
