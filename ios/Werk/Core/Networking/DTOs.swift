import Foundation

// Wire shapes from `openapi.yaml`. Decoded with `.convertFromSnakeCase`, so
// `pay_amount_pesewas` arrives as `payAmountPesewas`. Only the fields the app
// renders are declared; extra fields are ignored by `Decodable`.

struct PosterDTO: Decodable, Sendable {
    let id: String?
    let displayName: String?
    let verified: Bool?
}

struct JobDTO: Decodable, Sendable {
    let id: String
    let title: String
    let category: String
    let description: String?
    let payAmountPesewas: Int
    let payUnit: String
    let area: String
    let landmark: String?
    let startsAt: Date
    let durationMinutes: Int?
    let slots: Int?
    let slotsRemaining: Int?
    let requirements: String?
    let requiresVerifiedWorker: Bool?
    let status: String?
    let shortCode: String?
    let poster: PosterDTO?
    let posterVerified: Bool?
}

struct ApplicationDTO: Decodable, Sendable {
    let id: String
    let jobId: String
    let workerId: String?
    let status: String
    let agreementId: String?
    let createdAt: Date
}

struct CompletionDTO: Decodable, Sendable {
    let agreementId: String?
    let workerConfirmedAt: Date?
    let posterConfirmedAt: Date?
    let posterMarkedPaidAt: Date?
    let workerConfirmedPaidAt: Date?
    let isComplete: Bool?
    let hasOpenReport: Bool?
}

struct AgreementDTO: Decodable, Sendable {
    let id: String
    let jobId: String
    let workerId: String
    let posterId: String?
    let jobTitle: String?
    let shortCode: String?
    let payAmountPesewas: Int
    let payUnit: String
    let startsAt: Date
    let durationMinutes: Int?
    let locationText: String?
    let contactPhone: String?
    let acceptedAt: Date
    let completion: CompletionDTO?
    let canRate: Bool?
}

struct ReportDTO: Decodable, Sendable {
    let id: String
    let agreementId: String
    let status: String?
}

struct MeDTO: Decodable, Sendable {
    let id: String
    let phone: String
    let name: String?
    let role: String
    let verificationTier: String?
    let area: String?
    let categories: [String]?
    let bio: String?
    let ratingAvg: Double?
    let jobsCompleted: Int?
}

/// `MeUpdate`: only the fields the user changed are sent.
struct MeUpdateDTO: Encodable, Sendable, Equatable {
    var name: String?
    var area: String?
    var categories: [String]?
    /// Double optional: `.some(nil)` clears the bio (sent as `null`).
    var bio: String??

    var isEmpty: Bool { name == nil && area == nil && categories == nil && bio == nil }

    private enum CodingKeys: String, CodingKey { case name, area, categories, bio }

    func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(name, forKey: .name)
        try c.encodeIfPresent(area, forKey: .area)
        try c.encodeIfPresent(categories, forKey: .categories)
        if let bio {
            if let bio { try c.encode(bio, forKey: .bio) } else { try c.encodeNil(forKey: .bio) }
        }
    }
}

/// `JobCreate`, encoded with snake_case keys.
struct JobCreateDTO: Encodable, Sendable, Equatable {
    var title: String
    var category: String
    var description: String?
    var payAmountPesewas: Int
    var payUnit: String
    var area: String
    var landmark: String?
    var startsAt: Date
    var durationMinutes: Int?
    var slots: Int
    var requirements: String?
    var requiresVerifiedWorker: Bool
}

/// An applicant as the poster sees them. No phone, no ID data (privacy-review).
struct ApplicantDTO: Decodable, Sendable {
    let applicationId: String
    let workerId: String
    let name: String?
    let status: String
    let verificationTier: String
    let ratingAvg: Double?
    let jobsCompleted: Int
    let message: String?
    let appliedAt: Date?
}

struct PageDTO<Item: Decodable & Sendable>: Decodable, Sendable {
    let items: [Item]
    let nextCursor: String?
}

struct VerificationDTO: Decodable, Sendable {
    let id: String
    let status: String
}

struct RatingDTO: Decodable, Sendable {
    let agreementId: String
    let stars: Int
}

struct TokenPairDTO: Decodable, Sendable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
    let user: MeDTO?
}

struct OtpRequestDTO: Decodable, Sendable {
    let retryAfterSeconds: Int?
    /// Development only: the server omits it in production, and the app only
    /// shows it in DEBUG builds.
    let devCode: String?
}

struct ChangesDTO: Decodable, Sendable {
    let jobs: [JobDTO]?
    let applications: [ApplicationDTO]?
    let agreements: [AgreementDTO]?
    let nextCursor: String
    let hasMore: Bool
}

/// One per-op answer from `POST /v1/sync`. `entity` is decoded by `entity_type`.
struct SyncResultDTO: Decodable, Sendable {
    enum Entity: Sendable {
        case application(ApplicationDTO)
        case completion(CompletionDTO)
        case report(ReportDTO)
        case rating(RatingDTO)
        case other
    }

    let id: String
    let status: String
    let reason: String?
    let entity: Entity?

    private enum CodingKeys: String, CodingKey { case id, status, reason, entityType, entity }

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        status = try c.decode(String.self, forKey: .status)
        reason = try c.decodeIfPresent(String.self, forKey: .reason)
        let type = try c.decodeIfPresent(String.self, forKey: .entityType)
        guard c.contains(.entity), try !c.decodeNil(forKey: .entity) else {
            entity = nil
            return
        }
        switch type {
        case "application": entity = .application(try c.decode(ApplicationDTO.self, forKey: .entity))
        case "completion": entity = .completion(try c.decode(CompletionDTO.self, forKey: .entity))
        case "report": entity = .report(try c.decode(ReportDTO.self, forKey: .entity))
        case "rating": entity = .rating(try c.decode(RatingDTO.self, forKey: .entity))
        default: entity = .other
        }
    }
}

struct SyncPushResponseDTO: Decodable, Sendable {
    let results: [SyncResultDTO]
}

struct ErrorEnvelopeDTO: Decodable, Sendable {
    struct Body: Decodable, Sendable {
        let code: String
        let message: String?
    }
    let error: Body
}

/// No body (`204`).
struct EmptyDTO: Decodable, Sendable {}

enum WireFormat {
    static func encoder() -> JSONEncoder {
        let e = JSONEncoder()
        e.keyEncodingStrategy = .convertToSnakeCase
        e.dateEncodingStrategy = .custom { date, encoder in
            var c = encoder.singleValueContainer()
            try c.encode(timestamp(date))
        }
        return e
    }

    static func decoder() -> JSONDecoder {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        d.dateDecodingStrategy = .custom { decoder in
            let raw = try decoder.singleValueContainer().decode(String.self)
            if let date = parseDate(raw) { return date }
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Bad date \(raw)"))
        }
        return d
    }

    /// The backend sends `toISOString()` (with milliseconds); accept both forms.
    static func parseDate(_ raw: String) -> Date? {
        let withFraction = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        if let d = try? withFraction.parse(raw) { return d }
        return try? Date.ISO8601FormatStyle().parse(raw)
    }

    static func timestamp(_ date: Date) -> String {
        date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }
}
