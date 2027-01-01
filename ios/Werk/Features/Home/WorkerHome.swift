import SwiftData
import SwiftUI

struct WorkerHome: View {
    let now: Date
    let isLoading: Bool

    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Query private var agreements: [Agreement]
    @Query(sort: \JobApplication.createdAt, order: .reverse) private var applications: [JobApplication]
    @Query private var jobs: [Job]
    @Query private var profiles: [UserProfile]
    @Query private var queued: [OutboxOp]

    init(now: Date, isLoading: Bool) {
        self.now = now
        self.isLoading = isLoading
        // Every job ever synced stays on the phone; Home only needs these.
        // A whole day back covers one still running, and keeps the query the same all day.
        let cutoff = Calendar.current.startOfDay(for: now).addingTimeInterval(-86_400)
        _jobs = Query(filter: #Predicate<Job> { $0.startsAt >= cutoff })
    }

    private var pending: [String: Set<String>] { queued.typesByEntity }
    private var current: Agreement? { JobProgress.current(among: agreements, isWorker: true, now: now, pending: pending) }

    var body: some View {
        hero
        searchPill
        WerkSection(title: current == nil && openApplication != nil ? "Your application" : "Current job") { currentJob }
        WerkSection(title: "Jobs for you", onSeeAll: { router.openJobs() }) { jobsForYou }
    }

    private var hero: some View {
        HomeHeroCard(
            caption: "Earned so far",
            total: PayTotals.received(agreements),
            recordedHow: "you confirmed as paid",
            emptyNote: app.lastSyncedAt == nil ? "Not updated yet" : "Jobs you confirm as paid add up here",
            actions: [
                .init(title: "Find work", icon: "magnifyingglass") { router.openJobs() },
                .init(title: "My work", icon: "checklist") {
                    router.openWork(agreements.contains { !$0.isComplete } ? .upcoming : .applied)
                },
            ],
            corner: ("History", "History, completed jobs", { router.openWork(.completed) })
        )
    }

    /// Looks like the field on Jobs, and opens it with the keyboard up.
    private var searchPill: some View {
        HStack(spacing: 10) {
            Button { router.openJobs(.search) } label: {
                HStack(spacing: 10) {
                    Image(systemName: "magnifyingglass").accessibilityHidden(true)
                    Text("Search jobs or a job code").multilineTextAlignment(.leading)
                }
                .foregroundStyle(Color.werkMuted)
                .padding(.leading, 16)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            WerkFilterButton { router.openJobs(.filter) }
        }
        .padding(4)
        // Not a capsule: at large text sizes its round ends would cut into the words.
        .background(Color.werkPage, in: .rect(cornerRadius: 26))
        .overlay { RoundedRectangle(cornerRadius: 26).strokeBorder(Color.werkField, lineWidth: 1) }
    }

    // MARK: Current job

    @ViewBuilder private var currentJob: some View {
        if let agreement = current {
            CurrentJobCard(agreement: agreement, job: jobs.first { $0.id == agreement.jobId }, isWorker: true, now: now,
                           pending: pending[agreement.id] ?? [])
        } else if let (application, job) = openApplication {
            CurrentJobCard(application: application, job: job)
        } else if isLoading {
            LoadingCards(count: 1)
        } else if app.lastSyncedAt == nil {
            EmptyCard(icon: "wifi.exclamationmark", title: "Can't load your jobs", message: "Check your connection.",
                      actionTitle: "Try again") { Task { await app.sync() } }
        } else {
            EmptyCard(icon: "briefcase", title: "No current job", message: "Jobs you're accepted for show up here.",
                      actionTitle: "Find work") { router.openJobs() }
        }
    }

    /// The latest application still waiting for an answer. One for a job that
    /// has already started won't get one, so it doesn't hold the card.
    private var openApplication: (JobApplication, Job)? {
        for application in applications where application.status == "pending" && application.syncState != .failed {
            if let job = jobs.first(where: { $0.id == application.jobId }),
               JobsFilter.isUpcoming(startsAt: job.startsAt, now: now) {
                return (application, job)
            }
        }
        return nil
    }

    // MARK: Jobs for you

    @ViewBuilder private var jobsForYou: some View {
        let profile = profiles.first { $0.id == app.session?.userId }
        let suggested = Self.suggestedJobs(
            from: jobs,
            categories: profile?.categories ?? [],
            appliedJobIds: Set(applications.map(\.jobId)),
            isVerified: profile?.tier == .idVerified,
            now: now
        )
        if !suggested.isEmpty {
            ForEach(suggested.prefix(3)) { job in
                NavigationLink(value: JobRoute(id: job.id)) { JobCard(job: job) }
                    .buttonStyle(.werkCard)
            }
        } else if isLoading {
            LoadingCards()
        } else if app.lastSyncedAt == nil {
            EmptyCard(icon: "wifi.exclamationmark", title: "Can't load jobs",
                      message: "Check your connection, then pull down to try again.")
        } else {
            EmptyCard(icon: "sparkle.magnifyingglass", title: "No new jobs right now", message: "Pull down to check for new ones.")
        }
    }

    /// Open jobs that haven't started and that the worker hasn't applied for:
    /// their own kinds of work first, soonest first within each group. Jobs only
    /// a verified worker can get are left out for everyone else.
    static func suggestedJobs(from jobs: [Job], categories: [String], appliedJobIds: Set<String>,
                              isVerified: Bool, now: Date) -> [Job] {
        let open = jobs
            .filter { $0.status == "open" && JobsFilter.isUpcoming(startsAt: $0.startsAt, now: now) && !appliedJobIds.contains($0.id)
                && (isVerified || !$0.requiresVerifiedWorker) }
            .sorted { $0.startsAt < $1.startsAt }
        return open.filter { categories.contains($0.category) } + open.filter { !categories.contains($0.category) }
    }
}
