import SwiftData
import SwiftUI

struct JobsView: View {
    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Query(filter: #Predicate<Job> { $0.status == "open" }, sort: \Job.startsAt)
    private var jobs: [Job]
    @Query private var applications: [JobApplication]
    @Environment(\.scenePhase) private var scenePhase
    /// Jobs starting before this are hidden. Moved forward on appear, on
    /// refresh, on returning to the app and after each sync, so a job drops
    /// off the list once it has started rather than when the view was built.
    @State private var now = Date.now
    @State private var search = ""
    @State private var filter = JobsFilter()
    @State private var showingFilter = false
    @FocusState private var isSearching: Bool

    var body: some View {
        NavigationStack(path: router.path(for: .jobs)) {
            WerkPage {
                if let banner = app.offlineBanner { OfflineBanner(text: banner) }
                WerkSearchField(prompt: "Search jobs or a job code", text: $search,
                                activeFilters: filter.activeCount, isFocused: $isSearching) { showingFilter = true }
                CategoryPills(selection: $filter.category)
                if filter.isActive { filterLine }
                results
            }
            .werkRefreshable {
                now = .now
                await app.sync()
                if filter.isActive { try? await app.fetchJobs(matching: filter, now: now) }
                now = .now
            }
            .navigationTitle("Jobs")
            .navigationBarTitleDisplayMode(.large)
            .werkTabBarSpace()
            .navigationDestination(for: JobRoute.self) { JobDetailView(jobId: $0.id) }
            .navigationDestination(for: AgreementRoute.self) { AgreementDetailView(agreementId: $0.id) }
            .onChange(of: scenePhase) { _, phase in if phase == .active { now = .now } }
            .onChange(of: app.lastSyncedAt) { now = .now }
            .onChange(of: filter) { _, new in
                // Ask the server too, in case sync hasn't brought every match yet.
                if new.isActive {
                    let at = Date.now
                    now = at
                    Task { try? await app.fetchJobs(matching: new, now: at) }
                }
            }
        }
        .sheet(isPresented: $showingFilter) { FilterSheet(filter: $filter) }
        // On the stack, not the list: a job may be open on top when Home asks.
        .onAppear(perform: openRequest)
        .onChange(of: router.jobsRequest) { openRequest() }
        .onChange(of: router.tab) { _, tab in
            now = .now
            if tab != .jobs { isSearching = false }
        }
        // Otherwise iOS brings the keyboard back up on returning from a job.
        .onChange(of: router.depth(of: .jobs)) { _, depth in if depth > 0 { isSearching = false } }
    }

    /// What Home asked this tab to open with.
    private func openRequest() {
        guard let request = router.jobsRequest else { return }
        router.jobsRequest = nil
        switch request {
        case .filter: showingFilter = true
        case .search: Task { await $isSearching.takeFocus() }
        }
    }

    private var filterLine: some View {
        HStack(spacing: 12) {
            Text(filterSummary).font(.subheadline).foregroundStyle(Color.werkMuted)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            Button { filter = JobsFilter() } label: {
                Text("Clear").font(.subheadline.weight(.semibold)).foregroundStyle(Color.werkInk)
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Clear filters")
        }
    }

    private var filterSummary: String {
        var parts: [String] = []
        if let c = filter.category { parts.append(c.label) }
        let area = filter.area.trimmingCharacters(in: .whitespaces)
        if !area.isEmpty { parts.append(area) }
        if let pay = filter.minPayPesewas { parts.append("from \(Money.ghs(pay))") }
        return parts.joined(separator: " · ")
    }

    @ViewBuilder private var results: some View {
        let visible = filter.browsable(jobs, now: now).filter { JobSearch.matches($0, search) }
        if visible.isEmpty {
            emptyState
        } else {
            let answers = Dictionary(applications.map { ($0.jobId, $0) }, uniquingKeysWith: { $0.createdAt > $1.createdAt ? $0 : $1 })
            LazyVStack(spacing: WerkMetrics.gap) {
                ForEach(visible) { job in
                    NavigationLink(value: JobRoute(id: job.id)) {
                        JobCard(job: job, application: answers[job.id]?.displayStatus)
                    }
                        .buttonStyle(.werkCard)
                }
            }
        }
    }

    @ViewBuilder private var emptyState: some View {
        if !search.isEmpty {
            EmptyCard(icon: "magnifyingglass", title: "No results for “\(search)”",
                      message: "Check the spelling or try a new search.")
        } else if filter.isActive {
            EmptyCard(icon: "line.3.horizontal.decrease", title: "No jobs match",
                      message: "Try another kind of work, a different area or a lower minimum pay.",
                      actionTitle: "Clear filters") { filter = JobsFilter() }
        } else if app.isSyncing && app.lastSyncedAt == nil {
            LoadingCards()
        } else if app.lastSyncedAt == nil, app.lastReport?.failure != nil {
            EmptyCard(icon: "wifi.exclamationmark", title: "Can't load jobs",
                      message: "Check your connection. Jobs you've seen before stay on this phone.",
                      actionTitle: "Try again") { Task { await app.sync() } }
        } else {
            EmptyCard(icon: "briefcase", title: "No upcoming jobs", message: "Pull down to check for new ones.")
        }
    }
}

/// The commonest filter in one tap. Runs to the screen edges, so a cut-off
/// pill shows there is more to scroll to.
private struct CategoryPills: View {
    @Binding var selection: JobCategory?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    pill(nil, title: "All", icon: "square.grid.2x2.fill")
                    ForEach(JobCategory.allCases) { pill($0, title: $0.label, icon: $0.icon) }
                }
            }
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, WerkMetrics.gutter, for: .scrollContent)
            // The sheet can choose a category that is out of sight here.
            .onChange(of: selection) { _, category in
                withAnimation(reduceMotion ? nil : .spring(duration: 0.35, bounce: 0)) {
                    proxy.scrollTo(category, anchor: .center)
                }
            }
        }
        .padding(.horizontal, -WerkMetrics.gutter)
        .sensoryFeedback(.selection, trigger: selection)
    }

    private func pill(_ category: JobCategory?, title: String, icon: String) -> some View {
        ChoicePill(title: title, icon: icon, isSelected: category == selection) { selection = category }
            .id(category)
    }
}

/// A job in a list (Jobs, Home): what, where and how much on top, then when,
/// how long and how many places.
struct JobCard: View {
    let job: Job
    /// Where the worker's own application stands, if they applied.
    var application: JobStatus?
    @Environment(AppModel.self) private var app
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            header
            facts
            chips
        }
        .multilineTextAlignment(.leading)
        .werkCard()
        .accessibilityElement(children: .combine)
    }

    private var header: some View {
        // Earlier than the rest: beside a large amount, a long title gets too narrow.
        let isStacked = typeSize >= .xxLarge
        let layout = isStacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                               : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        return layout {
            CircleIcon(systemImage: JobCategory.icon(for: job.category), fill: .werkPage)
            VStack(alignment: .leading, spacing: 3) {
                Text(job.title).font(.headline).foregroundStyle(Color.werkInk)
                Text(job.area).font(.subheadline).foregroundStyle(Color.werkMuted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if isStacked {
                PayText(pesewas: job.payPesewas, unit: job.payUnit).font(.headline).foregroundStyle(Color.werkInk)
            } else {
                PayStack(pesewas: job.payPesewas, unit: job.payUnit).fixedSize()
            }
        }
    }

    private var facts: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                                                  : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        return layout {
            Group {
                LabeledColumn(label: "When", value: job.startsAt.jobDay(now: app.now), detail: job.startsAt.jobHour)
                if let minutes = job.durationMinutes { LabeledColumn(label: "How long", value: minutes.asDuration) }
                LabeledColumn(label: "Places left", value: "\(job.slotsRemaining) of \(job.slots)")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder private var chips: some View {
        if application != nil || job.posterVerified || job.requiresVerifiedWorker {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { chipList }
                VStack(alignment: .leading, spacing: 8) { chipList }
            }
        }
    }

    @ViewBuilder private var chipList: some View {
        if let application { StatusChip(application) }
        if job.posterVerified { VerifiedBadge() }
        if job.requiresVerifiedWorker {
            StatusChip(text: "Verified workers only", icon: "person.badge.shield.checkmark")
        }
    }
}
