import Foundation
import Observation

/// The Edit Profile form. Sends only what changed (`PATCH /v1/me`).
@MainActor
@Observable
final class ProfileEditModel {
    static let bioLimit = 280
    static let maxCategories = 5

    var name: String
    var area: String
    var categories: Set<String>
    var bio: String
    let isWorker: Bool

    private let original: (name: String, area: String, categories: Set<String>, bio: String)

    var isSaving = false
    var error: String?

    init(name: String?, area: String?, categories: [String], bio: String?, isWorker: Bool) {
        let start = (name: name ?? "", area: area ?? "", categories: Set(categories), bio: bio ?? "")
        self.name = start.name
        self.area = start.area
        self.categories = start.categories
        self.bio = start.bio
        self.isWorker = isWorker
        original = start
    }

    private func clean(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// Why Save is disabled, in words, or nil when the form is valid.
    var problem: String? {
        if clean(name).isEmpty { return "Enter your name." }
        if clean(name).count > 80 { return "Your name can be at most 80 characters." }
        if clean(area).isEmpty { return "Enter the area you live or work in." }
        if clean(area).count > 80 { return "The area can be at most 80 characters." }
        if isWorker && categories.count > Self.maxCategories { return "Choose up to \(Self.maxCategories) kinds of work." }
        if isWorker && bio.count > Self.bioLimit { return "Keep the bio to \(Self.bioLimit) characters." }
        return nil
    }

    func toggle(_ category: JobCategory) {
        if categories.contains(category.rawValue) {
            categories.remove(category.rawValue)
        } else if categories.count < Self.maxCategories {
            categories.insert(category.rawValue)
        }
    }

    /// Only the changed fields; categories and bio for workers only.
    var update: MeUpdateDTO {
        var u = MeUpdateDTO()
        if clean(name) != original.name { u.name = clean(name) }
        if clean(area) != original.area { u.area = clean(area) }
        if isWorker {
            if categories != original.categories {
                // Stable order: the enum's, so the request is deterministic.
                u.categories = JobCategory.allCases.map(\.rawValue).filter(categories.contains)
            }
            let newBio = clean(bio)
            if newBio != clean(original.bio) { u.bio = .some(newBio.isEmpty ? nil : newBio) }
        }
        return u
    }

    var hasChanges: Bool { !update.isEmpty }

    /// Returns true when saved.
    func save(using send: (MeUpdateDTO) async throws -> Void) async -> Bool {
        guard problem == nil else { error = problem; return false }
        isSaving = true
        defer { isSaving = false }
        do {
            try await send(update)
            error = nil
            return true
        } catch {
            self.error = Self.message(for: error)
            return false
        }
    }

    static func message(for error: any Error) -> String {
        switch error as? APIError {
        case .offline: "You're offline. Your profile can be changed when you're back online."
        case .server(_, "VALIDATION_FAILED", let message): message ?? "Something in the form isn't valid."
        default: "Couldn't save your profile. Try again."
        }
    }
}
