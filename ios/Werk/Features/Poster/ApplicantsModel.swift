import Foundation
import Observation
import SwiftData

/// Applicants for one job. Accept and reject go online (the contract has no
/// sync op for them; the slot check must happen on the server, AGENTS.md
/// rule 5). The list is cached in SwiftData so it still shows offline.
@MainActor
@Observable
final class ApplicantsModel {
    let jobId: String
    private let api: APIClient
    private let engine: SyncEngine
    private let context: ModelContext

    var isLoading = false
    var busy: Set<String> = []
    var error: String?
    var lastAccepted = 0

    /// One key per application, reused if the same accept is retried after a
    /// lost response, so the server never creates two agreements.
    private(set) var acceptKeys: [String: String] = [:]

    init(jobId: String, api: APIClient, engine: SyncEngine, context: ModelContext) {
        self.jobId = jobId
        self.api = api
        self.engine = engine
        self.context = context
    }

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let api = self.api
            let jobId = self.jobId
            let items = try await APIClient.allPages { try await api.applicants(jobId: jobId, cursor: $0) }
            let id = jobId
            let existing = try context.fetch(FetchDescriptor<Applicant>(predicate: #Predicate { $0.jobId == id }))
            let byId = Dictionary(existing.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            for dto in items {
                if let row = byId[dto.applicationId.lowercased()] {
                    row.apply(dto)
                } else {
                    context.insert(Applicant(dto: dto, jobId: jobId))
                }
            }
            try context.save()
            error = nil
        } catch {
            self.error = Self.message(for: error)
        }
    }

    func key(for applicationId: String) -> String {
        if let key = acceptKeys[applicationId] { return key }
        let key = UUID().uuidString.lowercased()
        acceptKeys[applicationId] = key
        return key
    }

    func accept(_ applicant: Applicant) async {
        let id = applicant.id
        busy.insert(id)
        defer { busy.remove(id) }
        do {
            let agreement = try await api.accept(applicationId: id, idempotencyKey: key(for: id))
            acceptKeys[id] = nil
            applicant.status = "accepted"
            try context.save()
            try await engine.store(agreement: agreement)
            lastAccepted += 1
            error = nil
        } catch APIError.offline {
            // Keep the key: the accept may have reached the server.
            error = Self.message(for: APIError.offline)
        } catch {
            acceptKeys[id] = nil
            self.error = Self.message(for: error)
        }
    }

    func reject(_ applicant: Applicant) async {
        let id = applicant.id
        busy.insert(id)
        defer { busy.remove(id) }
        do {
            let result = try await api.reject(applicationId: id)
            applicant.status = result.status
            try context.save()
            error = nil
        } catch {
            self.error = Self.message(for: error)
        }
    }

    static func message(for error: any Error) -> String {
        switch error as? APIError {
        case .offline: "You're offline. Accepting and declining need a connection."
        case .server(_, "SLOTS_FULL", _): "All places for this job are filled."
        case .server(_, "NOT_ALLOWED", _), .server(403, _, _): "You can only manage applicants for your own jobs."
        case .server(_, _, let message?): message
        default: "Something went wrong. Try again."
        }
    }
}
