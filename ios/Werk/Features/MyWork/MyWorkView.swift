import SwiftData
import SwiftUI

struct MyWorkView: View {
    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Query(sort: \JobApplication.createdAt, order: .reverse) private var applications: [JobApplication]
    @Query(sort: \Agreement.startsAt) private var agreements: [Agreement]
    @Query private var jobs: [Job]
    @Query private var queued: [OutboxOp]

    var body: some View {
        @Bindable var router = router
        NavigationStack(path: router.path(for: .work)) {
            WerkPage(spacing: 16) {
                if let banner = app.offlineBanner { OfflineBanner(text: banner) }
                SegmentPills(options: WorkSegment.allCases.map { (value: $0, title: $0.rawValue) },
                             selection: $router.workSegment)
                switch router.workSegment {
                case .applied: applicationCards
                case .upcoming: agreementCards(agreements.filter { !$0.isComplete }, empty: nothingUpcoming)
                case .completed: agreementCards(agreements.filter(\.isComplete), empty: nothingCompleted)
                }
            }
            .werkRefreshable { await app.sync() }
            .werkTabBarSpace()
            .navigationTitle("My Work")
            .navigationBarTitleDisplayMode(.large)
            .navigationDestination(for: AgreementRoute.self) { AgreementDetailView(agreementId: $0.id) }
            .navigationDestination(for: JobRoute.self) { JobDetailView(jobId: $0.id) }
        }
    }

    @ViewBuilder private var applicationCards: some View {
        let jobsById = Dictionary(jobs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        if applications.isEmpty {
            EmptyCard(icon: "paperplane", title: "No applications yet", message: "Jobs you apply for show up here.",
                      actionTitle: "Find work") { router.openJobs() }
        }
        LazyVStack(spacing: 16) {
            ForEach(applications) { application in
                ApplicationCard(application: application, job: jobsById[application.jobId],
                                agreement: agreements.first { $0.id == application.agreementId },
                                pending: queued.typesByEntity[application.agreementId ?? ""] ?? []) {
                    try? app.outbox.dismiss(application)
                }
            }
        }
    }

    @ViewBuilder private func agreementCards(_ list: [Agreement], empty: EmptyCard) -> some View {
        if list.isEmpty { empty }
        let pending = queued.typesByEntity
        LazyVStack(spacing: 16) {
            ForEach(list) { agreement in
                NavigationLink(value: AgreementRoute(id: agreement.id)) {
                    AgreementCard(agreement: agreement, isWorker: true, pending: pending[agreement.id] ?? [])
                }
                .buttonStyle(.werkCard)
            }
        }
    }

    private var nothingUpcoming: EmptyCard {
        EmptyCard(icon: "calendar", title: "Nothing upcoming",
                  message: "When a poster accepts you, the job appears here.",
                  actionTitle: "Find work") { router.openJobs() }
    }

    private var nothingCompleted: EmptyCard {
        EmptyCard(icon: "checkmark.circle", title: "No completed jobs",
                  message: "Jobs both sides confirmed as done appear here.")
    }
}

/// An accepted job at a glance: code and status, what it pays, when and where,
/// and how far along it is.
struct AgreementCard: View {
    let agreement: Agreement
    let isWorker: Bool
    let pending: Set<String>
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let columns = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                                                   : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
        VStack(alignment: .leading, spacing: 16) {
            CardHeader(status: JobProgress.status(of: agreement, isWorker: isWorker, now: app.now, pending: pending)) {
                if let code = agreement.shortCode { LabeledColumn(label: "Job code", value: code) } else { work }
            }
            if agreement.shortCode != nil { work }
            columns {
                LabeledColumn(label: "When", value: agreement.startsAt.jobDay(now: app.now), detail: agreement.startsAt.jobHour)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let place = agreement.locationText {
                    LabeledColumn(label: "Where", value: place)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            StepTracker(steps: JobProgress.steps(for: agreement, isWorker: isWorker))
        }
        .werkCard()
        .accessibilityElement(children: .combine)
    }

    private var work: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(agreement.jobTitle).font(.headline)
            PayText(pesewas: agreement.payPesewas, unit: agreement.payUnit).font(.subheadline.weight(.semibold))
        }
        .foregroundStyle(Color.werkInk)
        .multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true)
    }
}

/// One application. The card opens the agreement once there is one, the job
/// until then.
private struct ApplicationCard: View {
    let application: JobApplication
    let job: Job?
    /// Set once accepted and synced: the card then tells the agreement's story.
    let agreement: Agreement?
    let pending: Set<String>
    @Environment(AppModel.self) private var app
    let onRemove: () -> Void

    private var title: String { job?.title ?? "Job" }

    var body: some View {
        // Remove sits beside the link, not inside it, so each is its own button.
        VStack(spacing: 0) {
            link.buttonStyle(.werkCard)
            if application.syncState == .failed {
                Rectangle().fill(Color.werkLine).frame(height: 1)
                removeButton
            }
        }
        .werkCard(padding: 0)
    }

    @ViewBuilder private var link: some View {
        if let agreementId = application.agreementId {
            NavigationLink(value: AgreementRoute(id: agreementId)) { summary }
        } else {
            NavigationLink(value: JobRoute(id: application.jobId)) { summary }
        }
    }

    private var summary: some View {
        let status = agreement.map { JobProgress.status(of: $0, isWorker: true, now: app.now, pending: pending) }
            ?? application.displayStatus
        let steps = JobProgress.steps(for: application, agreement: agreement)
        return VStack(alignment: .leading, spacing: 16) {
            CardHeader(status: status) {
                Text(title).font(.headline).foregroundStyle(Color.werkInk)
                if let job {
                    Text("\(job.area) · \(job.startsAt.jobDay(now: app.now))").font(.subheadline).foregroundStyle(Color.werkMuted)
                }
            }
            if !steps.isEmpty { StepTracker(steps: steps) }
            if application.syncState != .synced, let detail = application.statusDetail {
                StatusLabel(text: detail, systemImage: status.icon, tone: status.tone)
            }
        }
        .multilineTextAlignment(.leading)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var removeButton: some View {
        Button(role: .destructive, action: onRemove) {
            Text("Remove")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkDanger)
                .frame(maxWidth: .infinity, minHeight: 48)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Remove, \(title)")
    }
}

/// What the card is about on the left, where it stands on the right. The left
/// side wraps; the status never does.
private struct CardHeader<Content: View>: View {
    let status: JobStatus
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // Earlier than the accessibility sizes: a long status would leave the
        // title too narrow for whole words.
        let stacks = typeSize >= .xxLarge
        let layout = stacks ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        layout {
            VStack(alignment: .leading, spacing: 3) { content }
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            StatusChip(status).fixedSize(horizontal: !stacks, vertical: false)
        }
    }
}
