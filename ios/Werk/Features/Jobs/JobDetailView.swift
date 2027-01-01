import SwiftData
import SwiftUI

/// One job, from any list. The stack that pushes it also needs a destination
/// for `AgreementRoute`, for "Open agreement".
struct JobDetailView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Query private var jobs: [Job]
    @Query private var applications: [JobApplication]
    @Query private var profiles: [UserProfile]
    @Query private var agreements: [Agreement]
    @Query private var queued: [OutboxOp]
    @State private var applied = 0

    init(jobId: String) {
        _jobs = Query(filter: #Predicate<Job> { $0.id == jobId })
        _applications = Query(filter: #Predicate<JobApplication> { $0.jobId == jobId },
                              sort: \JobApplication.createdAt, order: .reverse)
        _agreements = Query(filter: #Predicate<Agreement> { $0.jobId == jobId })
    }

    /// The latest one counts: applying again replaces one the server refused.
    private var application: JobApplication? { applications.first }

    private var agreement: Agreement? { agreements.first { $0.id == application?.agreementId } }

    private var isVerifiedWorker: Bool {
        profiles.first { $0.id == app.session?.userId }?.tier == .idVerified
    }

    var body: some View {
        Group {
            if let job = jobs.first {
                page(job)
            } else {
                WerkPage {
                    EmptyCard(icon: "briefcase", title: "Job not found", message: "It may have been removed.")
                }
            }
        }
        .navigationTitle("Job")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func page(_ job: Job) -> some View {
        WerkPage(spacing: 20) {
            JobHeader(job: job, status: agreement.map {
                JobProgress.status(of: $0, isWorker: true, now: app.now, pending: queued.typesByEntity[$0.id] ?? [])
            }
                ?? application?.displayStatus ?? Availability(job).status)
            if let application {
                let steps = JobProgress.steps(for: application, agreement: agreement)
                if !steps.isEmpty { StepTracker(steps: steps) }
                // Once it is sent, the tracker says who it waits for.
                if application.syncState != .synced, let detail = application.statusDetail {
                    let status = application.displayStatus
                    StatusLabel(text: detail, systemImage: status.icon, tone: status.tone)
                }
            }
            details(job)
            if job.requiresVerifiedWorker {
                StatusLabel(text: "Only verified workers can be accepted for this job.",
                            systemImage: "person.badge.shield.checkmark",
                            tone: isVerifiedWorker ? .neutral : .pending)
                    .werkCard()
            }
            if let text = job.jobDescription, !text.isEmpty { TextCard(title: "About the job", text: text) }
            if let text = job.requirements, !text.isEmpty { TextCard(title: "What you'll need", text: text) }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { NextStepBar(job: job, application: application) { applied += 1 } }
        .sensoryFeedback(.success, trigger: applied)
        // Applying brings in the tracker and changes the bar.
        .animation(reduceMotion ? nil : .spring(duration: 0.35, bounce: 0), value: application?.id)
    }

    private func details(_ job: Job) -> some View {
        TintedCard(title: "Job details", icon: "briefcase.fill") {
            DetailRow("When", job.startsAt.jobTime)
            if let minutes = job.durationMinutes { DetailRow("How long", minutes.asDuration) }
            DetailRow("Where", [job.area, job.landmark].compactMap { $0 }.joined(separator: " · "))
            DetailRow("Places left", "\(job.slotsRemaining) of \(job.slots)")
            DetailRow("Kind of work", job.category.capitalized)
            // The server can say a poster is verified without sending the name.
            if job.givenPosterName != nil || job.posterVerified {
                DetailRow(label: "Posted by") {
                    VStack(alignment: typeSize.isAccessibilitySize ? .leading : .trailing, spacing: 6) {
                        if let name = job.givenPosterName { Text(name) }
                        if job.posterVerified { VerifiedBadge() }
                    }
                }
            }
        }
    }
}

/// Whether a worker can still apply: the job is open and has a place left.
private enum Availability {
    case open, filled, closed

    init(_ job: Job) {
        switch job.status {
        case "open": self = job.slotsRemaining == 0 ? .filled : .open
        case "filled": self = .filled
        default: self = .closed
        }
    }

    var status: JobStatus {
        switch self {
        case .open: JobStatus(text: "Open", icon: "checkmark.circle", tone: .info)
        case .filled: JobStatus(text: "Filled", icon: "person.2.fill", tone: .neutral)
        case .closed: JobStatus(text: "Closed", icon: "xmark.circle", tone: .neutral)
        }
    }

    /// Why Apply is off.
    var reason: String? {
        switch self {
        case .open: nil
        case .filled: "All places are filled."
        case .closed: "This job is closed."
        }
    }
}

/// Category, code and status in one row, then the title and the pay.
private struct JobHeader: View {
    let job: Job
    let status: JobStatus

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 0) {
                    identity
                    Spacer(minLength: 8)
                    StatusChip(status)
                }
                VStack(alignment: .leading, spacing: 12) {
                    identity
                    StatusChip(status)
                }
            }
            VStack(alignment: .leading, spacing: 6) {
                Text(job.title).font(.title2.bold()).foregroundStyle(Color.werkInk)
                    .accessibilityAddTraits(.isHeader)
                PayHeadline(pesewas: job.payPesewas, unit: job.payUnit)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var identity: some View {
        HStack(spacing: 12) {
            CircleIcon(systemImage: JobCategory.icon(for: job.category), size: 56)
            if let code = job.shortCode { JobCodeLabel(code: code) }
        }
    }
}

/// The poster's own words.
private struct TextCard: View {
    let title: String
    let text: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.headline).accessibilityAddTraits(.isHeader)
            Text(text).font(.subheadline)
        }
        .foregroundStyle(Color.werkInk)
        .fixedSize(horizontal: false, vertical: true)
        .werkCard()
    }
}

/// Always under the thumb: apply, or open the agreement. No bar when there is
/// nothing to do.
private struct NextStepBar: View {
    @Environment(AppModel.self) private var app
    let job: Job
    let application: JobApplication?
    /// The page plays the haptic: this bar is gone by then.
    let onApplied: () -> Void
    @State private var applyError: String?

    /// Not applied yet, or the server refused the last try.
    private var canApply: Bool { application == nil || application?.syncState == .failed }

    var body: some View {
        if application?.agreementId != nil || canApply {
            WerkBottomBar(error: applyError, hint: canApply ? Availability(job).reason : nil) {
                if let id = application?.agreementId {
                    NavigationLink("Open agreement", value: AgreementRoute(id: id)).buttonStyle(.werkPrimary)
                } else if canApply {
                    Button(action: apply) { Label("Apply", systemImage: "paperplane") }
                        .buttonStyle(.werkPrimary)
                        .disabled(Availability(job) != .open)
                }
            }
        }
    }

    private func apply() {
        do {
            if let application, application.syncState == .failed { try app.outbox.dismiss(application) }
            try app.outbox.apply(toJob: job.id)
            applyError = nil
            onApplied()
            Task { await app.sync() }
        } catch {
            applyError = "Couldn't save your application on this phone. Try again."
        }
    }
}
