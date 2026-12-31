import Foundation

/// How a status reads: the words, an icon and a tone. Never colour alone.
struct JobStatus: Equatable {
    let text: String
    let icon: String
    let tone: StatusTone
}

enum StatusTone: Sendable { case neutral, info, ok, pending, danger }

/// One stop on the tracker (Accepted — Work done — Paid).
struct TrackStep: Identifiable, Equatable {
    enum State { case done, current, todo }
    let title: String
    var at: Date?
    var detail: String?
    let state: State
    var id: String { title }
}

struct TimelineEvent: Identifiable, Equatable {
    let at: Date
    let text: String
    var id: String { text }
}

/// What the user can do next on an agreement.
enum NextAction: Equatable { case confirmDone, recordPayment, rate }

/// Where a job stands, worked out from the synced rows. Pure, so every screen
/// (Home, My Work, the agreement, the poster's hires) tells the same story.
enum JobProgress {
    // MARK: Tracker

    /// Exactly one step is `.current`: the first that isn't finished.
    static func steps(for a: Agreement, isWorker: Bool) -> [TrackStep] {
        let confirmations = [a.workerConfirmedAt, a.posterConfirmedAt].compactMap { $0 }
        let bothDone = a.isComplete || confirmations.count == 2
        let oneSide = a.workerConfirmedAt != nil
            ? (isWorker ? "You confirmed" : "Worker confirmed")
            : (isWorker ? "Poster confirmed" : "You confirmed")
        let work = TrackStep(
            title: "Work done",
            at: bothDone ? confirmations.max() : nil,
            detail: !bothDone && confirmations.count == 1 ? oneSide : nil,
            state: bothDone ? .done : .current
        )
        let received = a.workerConfirmedPaidAt != nil
        let paid = TrackStep(
            title: "Paid",
            at: a.workerConfirmedPaidAt,
            detail: !received && a.posterMarkedPaidAt != nil ? "Marked paid" : nil,
            state: received ? .done : (bothDone ? .current : .todo)
        )
        return [TrackStep(title: "Accepted", at: a.acceptedAt, state: .done), work, paid]
    }

    /// Empty once an application has ended (not selected, withdrawn, refused):
    /// there is no journey left to draw.
    /// An accepted one continues as its agreement's steps, once that has synced.
    static func steps(for application: JobApplication, agreement: Agreement? = nil) -> [TrackStep] {
        if let agreement { return steps(for: agreement, isWorker: true) }
        guard application.syncState != .failed, !["rejected", "withdrawn"].contains(application.status) else { return [] }
        let sent = application.syncState == .synced
        let accepted = application.status == "accepted"
        return [
            TrackStep(title: "Applied", at: sent ? application.createdAt : nil,
                      detail: sent ? nil : "Waiting to send", state: sent ? .done : .current),
            TrackStep(title: "Accepted", detail: sent && !accepted ? "Waiting for poster" : nil,
                      state: accepted ? .done : (sent ? .current : .todo)),
            TrackStep(title: "Paid", state: accepted ? .current : .todo),
        ]
    }

    /// How much of the bar between two stops is filled.
    static func fill(from: TrackStep.State, to: TrackStep.State) -> Double {
        guard from == .done else { return 0 }
        return to == .done ? 1 : 0.5
    }

    // MARK: Next step

    /// In the order the user should take them. Mirrors the server's rules, so
    /// nothing offered here is refused: an open report blocks confirming
    /// (`REPORT_OPEN`) but not a payment declaration.
    static func nextActions(for a: Agreement, isWorker: Bool, pending: Set<String>) -> [NextAction] {
        let confirmed = (isWorker ? a.workerConfirmedAt : a.posterConfirmedAt) != nil
        let paymentRecorded = (isWorker ? a.workerConfirmedPaidAt : a.posterMarkedPaidAt) != nil
        var actions: [NextAction] = []
        if !confirmed, !a.hasOpenReport, !pending.contains("COMPLETE") { actions.append(.confirmDone) }
        if confirmed, !paymentRecorded, !pending.contains("PAID") { actions.append(.recordPayment) }
        if a.isComplete, a.canRate, a.myRatingStars == nil, !pending.contains("RATE") { actions.append(.rate) }
        return actions
    }

    // MARK: Status

    /// `pending` holds the types of this agreement's actions still on the phone,
    /// so nobody is asked again for something they already did offline.
    static func status(of a: Agreement, isWorker: Bool, now: Date, pending: Set<String> = []) -> JobStatus {
        if a.hasOpenReport { return JobStatus(text: "On hold", icon: "exclamationmark.bubble.fill", tone: .pending) }
        if !pending.isDisjoint(with: ["COMPLETE", "PAID"]) {
            return JobStatus(text: "Waiting to send", icon: "clock.arrow.circlepath", tone: .info)
        }
        if a.isComplete {
            if a.workerConfirmedPaidAt != nil {
                return JobStatus(text: "Completed", icon: "checkmark.circle.fill", tone: .ok)
            }
            if a.posterMarkedPaidAt != nil {
                return isWorker ? JobStatus(text: "Confirm you were paid", icon: "banknote.fill", tone: .pending)
                                : JobStatus(text: "Marked paid", icon: "banknote", tone: .info)
            }
            return isWorker ? JobStatus(text: "Awaiting payment", icon: "banknote", tone: .info)
                            : JobStatus(text: "Mark as paid", icon: "banknote.fill", tone: .pending)
        }
        let mine = isWorker ? a.workerConfirmedAt : a.posterConfirmedAt
        let theirs = isWorker ? a.posterConfirmedAt : a.workerConfirmedAt
        if mine != nil {
            return JobStatus(text: isWorker ? "Waiting for poster" : "Waiting for worker", icon: "hourglass", tone: .info)
        }
        if theirs != nil || now >= end(of: a) {
            return JobStatus(text: "Confirm it's done", icon: "exclamationmark.circle.fill", tone: .pending)
        }
        return now < a.startsAt
            ? JobStatus(text: "Upcoming", icon: "calendar", tone: .info)
            : JobStatus(text: "In progress", icon: "hammer.fill", tone: .info)
    }

    /// Without a planned length there is no honest "it should be over by now",
    /// so the job stays in progress for the rest of that day.
    private static func end(of a: Agreement) -> Date {
        a.startsAt.addingTimeInterval(Double(a.durationMinutes ?? 24 * 60) * 60)
    }

    // MARK: Timeline

    static func timeline(for a: Agreement, isWorker: Bool) -> [TimelineEvent] {
        var events = [TimelineEvent(at: a.acceptedAt, text: isWorker
            ? "The poster accepted you. The terms are fixed."
            : "You accepted the worker. The terms are fixed.")]
        if let at = a.workerConfirmedAt {
            events.append(TimelineEvent(at: at, text: "\(isWorker ? "You" : "The worker") confirmed the work is done."))
        }
        if let at = a.posterConfirmedAt {
            events.append(TimelineEvent(at: at, text: "\(isWorker ? "The poster" : "You") confirmed the work is done."))
        }
        if let at = a.posterMarkedPaidAt {
            events.append(TimelineEvent(at: at, text: "\(isWorker ? "The poster" : "You") marked the job as paid."))
        }
        if let at = a.workerConfirmedPaidAt {
            events.append(TimelineEvent(at: at, text: "\(isWorker ? "You" : "The worker") confirmed the payment arrived."))
        }
        return events.sorted { $0.at < $1.at }
    }

    // MARK: Home

    /// The one job Home puts first: something waiting on the user, else the
    /// next that isn't over, else the latest. An old job that waits on someone
    /// else must not hide tomorrow's. Finished and paid jobs never count.
    /// `pending` maps an agreement's id to its unsent action types.
    static func current(among agreements: [Agreement], isWorker: Bool, now: Date, pending: [String: Set<String>] = [:]) -> Agreement? {
        let live = agreements.filter { !($0.isComplete && $0.workerConfirmedPaidAt != nil) }.sorted { $0.startsAt < $1.startsAt }
        return live.first {
            !$0.hasOpenReport && status(of: $0, isWorker: isWorker, now: now, pending: pending[$0.id] ?? []).tone == .pending
        } ?? live.first { !$0.isComplete && now < end(of: $0) } ?? live.last
    }
}

/// Totals of pay the two sides *recorded*. WERK never holds or moves money
/// (AGENTS.md rule 6), so nothing here is a balance.
enum PayTotals {
    struct Total: Equatable {
        var pesewas = 0
        var jobs = 0
        /// Hourly jobs with no planned length: their total isn't known, so
        /// they are left out and the card says so.
        var unknown = 0
    }

    /// The agreed pay for the whole job: hourly pay times the planned hours.
    /// Nil for an hourly job with no planned length.
    static func agreed(_ a: Agreement) -> Int? {
        guard a.payUnit == .hour else { return a.payPesewas }
        return a.durationMinutes.map { a.payPesewas * $0 / 60 }
    }

    /// Worker: jobs whose payment they confirmed receiving.
    static func received(_ agreements: [Agreement]) -> Total { sum(agreements.filter { $0.workerConfirmedPaidAt != nil }) }

    /// Poster: jobs they marked as paid, leaving out any under dispute.
    static func paidOut(_ agreements: [Agreement]) -> Total {
        sum(agreements.filter { $0.posterMarkedPaidAt != nil && !$0.hasOpenReport })
    }

    private static func sum(_ agreements: [Agreement]) -> Total {
        let known = agreements.compactMap(agreed)
        return Total(pesewas: known.reduce(0, +), jobs: known.count, unknown: agreements.count - known.count)
    }
}

/// Text search over jobs already on the phone, including the code (J4821)
/// that people read out to each other or see on USSD.
enum JobSearch {
    static func matches(_ job: Job, _ text: String) -> Bool {
        let term = text.trimmingCharacters(in: .whitespaces)
        guard !term.isEmpty else { return true }
        return [job.title, job.area, job.category, job.shortCode ?? ""].contains { $0.localizedCaseInsensitiveContains(term) }
    }
}

extension JobCategory {
    var icon: String {
        switch self {
        case .hospitality: "fork.knife"
        case .events: "party.popper.fill"
        case .retail: "bag.fill"
        case .cleaning: "bubbles.and.sparkles.fill"
        case .moving: "shippingbox.fill"
        case .errands: "bicycle"
        case .stocktaking: "list.clipboard.fill"
        case .other: "briefcase.fill"
        }
    }

    static func icon(for raw: String?) -> String {
        raw.flatMap(JobCategory.init(rawValue:))?.icon ?? "briefcase.fill"
    }
}

extension Sequence where Element == OutboxOp {
    /// Unsent action types by the row they are about.
    var typesByEntity: [String: Set<String>] {
        reduce(into: [:]) { $0[$1.entityId, default: []].insert($1.type) }
    }
}

extension Job {
    /// Nil when the server only sent its stand-in for a poster with no name.
    var givenPosterName: String? { posterName == "WERK poster" ? nil : posterName }
}

extension Applicant {
    /// Nil for a worker who hasn't given a name: `name` holds "Worker" then.
    var givenName: String? { name == "Worker" ? nil : name }
}
