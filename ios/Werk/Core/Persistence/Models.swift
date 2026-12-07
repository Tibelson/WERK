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

enum WerkSchema {
    static let models: [any PersistentModel.Type] = [
        Job.self, JobApplication.self, Agreement.self, OutboxOp.self, SyncMeta.self,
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
