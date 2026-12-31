import Foundation

/// Rules for the Post a Job form. The form edits a `JobDraft` in SwiftData
/// (saved on every change, so a half-filled job survives the app closing);
/// this turns a draft into a valid `JobCreate` or says what's missing.
enum PostJobRules {
    static func problems(_ d: JobDraft, now: Date = .now) -> [String] {
        // In the form's order: the first one is shown above the Post button.
        var out: [String] = []
        let title = d.title.trimmingCharacters(in: .whitespacesAndNewlines)
        if title.isEmpty { out.append("Give the job a title.") }
        if title.count > 120 { out.append("The title can be at most 120 characters.") }
        if d.area.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { out.append("Say which area the job is in.") }
        if d.startsAt < now { out.append("Pick a start time in the future.") }
        if Money.pesewas(from: d.payText) == nil || Money.pesewas(from: d.payText) == 0 {
            out.append("Enter the pay in cedis, e.g. 80 or 80.50.")
        }
        if !(1...50).contains(d.slots) { out.append("Workers needed must be between 1 and 50.") }
        if d.durationMinutes < 15 { out.append("The job must last at least 15 minutes.") }
        if d.jobDescription.count > 2000 { out.append("The description can be at most 2,000 characters.") }
        if d.requirements.count > 500 { out.append("Requirements can be at most 500 characters.") }
        return out
    }

    static func request(from d: JobDraft, now: Date = .now) -> JobCreateDTO? {
        guard problems(d, now: now).isEmpty, let pay = Money.pesewas(from: d.payText) else { return nil }
        func optional(_ s: String) -> String? {
            let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        return JobCreateDTO(
            title: d.title.trimmingCharacters(in: .whitespacesAndNewlines),
            category: d.category,
            description: optional(d.jobDescription),
            payAmountPesewas: pay,
            payUnit: d.payUnitRaw,
            area: d.area.trimmingCharacters(in: .whitespacesAndNewlines),
            landmark: optional(d.landmark),
            startsAt: d.startsAt,
            durationMinutes: d.durationMinutes,
            slots: d.slots,
            requirements: optional(d.requirements),
            requiresVerifiedWorker: d.requiresVerifiedWorker
        )
    }

    static func message(for error: any Error) -> String {
        switch error as? APIError {
        case .offline: "You're offline. Your draft is saved on this phone; post it when you're back online."
        case .server(403, _, _): "Only poster accounts can post jobs."
        case .server(_, _, let message?): message
        default: "Couldn't post the job. Try again."
        }
    }
}
