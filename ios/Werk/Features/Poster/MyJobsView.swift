import SwiftData
import SwiftUI

/// The poster's jobs, newest start first: the ones still running, then the
/// past ones. The toolbar + posts another (HIG: not a floating button).
struct MyJobsView: View {
    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Query(sort: \Job.startsAt, order: .reverse) private var allJobs: [Job]
    @Query private var applications: [JobApplication]
    @State private var loadError: String?

    private var jobs: [Job] {
        guard let me = app.session?.userId else { return [] }
        return allJobs.filter { $0.posterId == me }
    }

    private var waiting: [String: Int] {
        Dictionary(grouping: applications.filter { $0.status == "pending" && $0.workerId != app.session?.userId }, by: \.jobId)
            .mapValues(\.count)
    }

    var body: some View {
        let jobs = jobs, waiting = waiting
        NavigationStack(path: router.path(for: .jobs)) {
            WerkPage {
                if let banner = app.offlineBanner { OfflineBanner(text: banner) }
                if jobs.isEmpty {
                    emptyState
                } else {
                    section("Active", jobs.filter { $0.isActive(now: app.now) }, waiting)
                    section("Past", jobs.filter { !$0.isActive(now: app.now) }, waiting)
                }
            }
            .werkRefreshable { await reload() }
            .task { await reload() }
            // New applicants matter most here, so ask each time it is opened.
            .onChange(of: router.tab) { _, tab in if tab == .jobs { Task { await reload() } } }
            .navigationTitle("My Jobs")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Post a job", systemImage: "plus") { router.isPostingJob = true }
                        .labelStyle(.iconOnly)
                        .buttonStyle(.borderedProminent)
                        .buttonBorderShape(.circle)
                        .tint(.werkInk)
                }
            }
            .navigationDestination(for: JobRoute.self) { PosterJobDetailView(jobId: $0.id) }
            .navigationDestination(for: AgreementRoute.self) { AgreementDetailView(agreementId: $0.id) }
            .werkTabBarSpace()
        }
    }

    private func reload() async {
        await app.sync()
        do {
            try await app.refreshMyJobs()
            loadError = nil
        } catch {
            loadError = "Can't load your jobs. Check your connection."
        }
    }

    @ViewBuilder private func section(_ title: String, _ jobs: [Job], _ waiting: [String: Int]) -> some View {
        if !jobs.isEmpty {
            WerkSection(title: title) {
                LazyVStack(spacing: WerkMetrics.gap) {
                    ForEach(jobs) { job in
                        NavigationLink(value: JobRoute(id: job.id)) {
                            PosterJobCard(job: job, waiting: job.takesApplicants(now: app.now) ? waiting[job.id, default: 0] : 0)
                        }
                        .buttonStyle(.werkCard)
                    }
                }
            }
        }
    }

    @ViewBuilder private var emptyState: some View {
        if app.lastSyncedAt == nil, app.isSyncing {
            LoadingCards()
        } else if let loadError, app.lastSyncedAt == nil {
            EmptyCard(icon: "wifi.exclamationmark", title: "Can't load your jobs", message: loadError,
                      actionTitle: "Try again") { Task { await reload() } }
        } else {
            EmptyCard(icon: "briefcase", title: "No jobs posted yet", message: "Post a job and workers nearby can apply.",
                      actionTitle: "Post a job") { router.isPostingJob = true }
        }
    }
}

/// One of the poster's jobs, on My Jobs and on Home.
struct PosterJobCard: View {
    let job: Job
    let waiting: Int
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            StackingRow(alignment: .top) {
                CircleIcon(systemImage: JobCategory.icon(for: job.category), fill: .werkPage)
                VStack(alignment: .leading, spacing: 4) {
                    Text(job.title).font(.headline).foregroundStyle(Color.werkInk)
                    Group {
                        Text(job.area)
                        Text("\(job.startsAt.jobDay(now: app.now)), \(job.startsAt.jobHour)")
                    }
                    .font(.subheadline)
                    .foregroundStyle(Color.werkMuted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                PayStack(pesewas: job.payPesewas, unit: job.payUnit).layoutPriority(1)
            }
            VStack(alignment: .leading, spacing: 8) {
                StackingRow(spacing: 10) {
                    StatusChip(job.posterStatus(now: app.now))
                    if job.status == "open", job.isActive(now: app.now) {
                        Text("\(job.slotsRemaining) of \(job.slots) places left")
                            .font(.subheadline)
                            .foregroundStyle(Color.werkMuted)
                    }
                }
                if waiting > 0 {
                    StatusChip(text: waiting == 1 ? "1 applicant waiting" : "\(waiting) applicants waiting",
                               icon: "person.badge.clock", tone: .pending)
                }
            }
        }
        .multilineTextAlignment(.leading)
        .werkCard()
        .accessibilityElement(children: .combine)
    }
}

extension Job {
    /// Still ahead or under way. The server leaves a job open or filled after
    /// its date, so the date decides too; without a planned length, a day.
    func isActive(now: Date) -> Bool {
        ["open", "filled", "in_progress"].contains(status)
            && now < startsAt.addingTimeInterval(Double(durationMinutes ?? 24 * 60) * 60)
    }

    /// Once every place is taken, or the job is over, there is no one left to accept.
    func takesApplicants(now: Date) -> Bool { slotsRemaining > 0 && isActive(now: now) }

    /// How the job reads to the person who posted it.
    func posterStatus(now: Date) -> JobStatus {
        switch status {
        case "open" where !isActive(now: now): JobStatus(text: "Ended", icon: "clock", tone: .neutral)
        case "open": JobStatus(text: "Open", icon: "checkmark.circle", tone: .info)
        case "filled": JobStatus(text: "Filled", icon: "person.3.fill", tone: .ok)
        case "in_progress": JobStatus(text: "In progress", icon: "hammer", tone: .info)
        case "completed": JobStatus(text: "Completed", icon: "checkmark.circle", tone: .ok)
        case "cancelled": JobStatus(text: "Cancelled", icon: "xmark.circle", tone: .neutral)
        default: JobStatus(text: status.capitalized, icon: "circle", tone: .neutral)
        }
    }
}
