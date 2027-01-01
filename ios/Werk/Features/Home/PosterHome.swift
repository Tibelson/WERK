import SwiftData
import SwiftUI

struct PosterHome: View {
    let now: Date
    let isLoading: Bool

    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Query private var agreements: [Agreement]
    @Query(sort: \Job.startsAt, order: .reverse) private var allJobs: [Job]
    @Query(filter: #Predicate<JobApplication> { $0.status == "pending" }) private var pending: [JobApplication]
    @Query private var applicants: [Applicant]
    @Query private var queued: [OutboxOp]

    private var jobs: [Job] {
        guard let me = app.session?.userId else { return [] }
        return allJobs.filter { $0.posterId == me }
    }

    var body: some View {
        let jobs = jobs
        let withPlaces = Set(jobs.filter { $0.takesApplicants(now: now) }.map(\.id))
        let waiting = Dictionary(grouping: pending.filter { $0.workerId != app.session?.userId && withPlaces.contains($0.jobId) },
                                 by: \.jobId).mapValues(\.count)

        hero(waiting: jobs.reduce(0) { $0 + waiting[$1.id, default: 0] })
        WerkSection(title: "Current job") { currentJob(among: jobs) }
        if !jobs.isEmpty {
            WerkSection(title: "Your jobs", onSeeAll: { router.openJobs() }) {
                ForEach(Self.neediestFirst(jobs, waiting: waiting, now: now).prefix(3)) { job in
                    NavigationLink(value: JobRoute(id: job.id)) {
                        PosterJobCard(job: job, waiting: waiting[job.id, default: 0])
                    }
                    .buttonStyle(.werkCard)
                }
            }
        }
    }

    private func hero(waiting: Int) -> some View {
        HomeHeroCard(
            caption: "Paid to workers",
            total: PayTotals.paidOut(agreements),
            recordedHow: "you marked as paid",
            emptyNote: app.lastSyncedAt == nil ? "Not updated yet" : "Jobs you mark as paid add up here",
            actions: [
                .init(title: "Post a job", icon: "plus") { router.isPostingJob = true },
                .init(title: "My jobs", icon: "briefcase") { router.openJobs() },
            ],
            corner: waiting == 0 ? nil : (
                waiting == 1 ? "1 applicant" : "\(waiting) applicants",
                waiting == 1 ? "1 applicant waiting" : "\(waiting) applicants waiting",
                { router.openJobs() }
            )
        )
    }

    @ViewBuilder private func currentJob(among jobs: [Job]) -> some View {
        let pending = queued.typesByEntity
        if let agreement = JobProgress.current(among: agreements, isWorker: false, now: now, pending: pending) {
            CurrentJobCard(agreement: agreement, job: jobs.first { $0.id == agreement.jobId }, isWorker: false,
                           workerName: name(ofWorker: agreement.workerId), now: now, pending: pending[agreement.id] ?? [])
        } else if isLoading {
            LoadingCards(count: 1)
        } else if app.lastSyncedAt == nil {
            EmptyCard(icon: "wifi.exclamationmark", title: "Can't load your jobs", message: "Check your connection.",
                      actionTitle: "Try again") { Task { await app.sync() } }
        } else {
            EmptyCard(icon: "person.2", title: "No one is working for you right now", message: "When you accept a worker, the job shows up here.",
                      actionTitle: jobs.isEmpty ? "Post a job" : nil) { router.isPostingJob = true }
        }
    }

    private func name(ofWorker id: String) -> String? {
        applicants.first { $0.workerId == id }?.givenName
    }

    /// Jobs with applicants to answer first, then those still running, then
    /// past ones. Within each group the order given stays, as on My Jobs.
    static func neediestFirst(_ jobs: [Job], waiting: [String: Int], now: Date) -> [Job] {
        let answered = jobs.filter { waiting[$0.id] == nil }
        return jobs.filter { waiting[$0.id] != nil } + answered.filter { $0.isActive(now: now) }
            + answered.filter { !$0.isActive(now: now) }
    }
}
