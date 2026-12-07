import SwiftData
import SwiftUI

struct JobsView: View {
    @Environment(AppModel.self) private var app
    @Query(filter: #Predicate<Job> { $0.status == "open" }, sort: \Job.startsAt)
    private var jobs: [Job]
    @State private var search = ""
    @State private var filter = JobsFilter()
    @State private var showingFilter = false

    private var visible: [Job] {
        let term = search.trimmingCharacters(in: .whitespaces)
        let filtered = jobs.filter(filter.matches)
        guard !term.isEmpty else { return filtered }
        return filtered.filter {
            $0.title.localizedCaseInsensitiveContains(term)
                || $0.area.localizedCaseInsensitiveContains(term)
                || $0.category.localizedCaseInsensitiveContains(term)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                if let banner = app.offlineBanner {
                    Section { OfflineBanner(text: banner) }
                }
                if filter.isActive {
                    Section {
                        HStack {
                            Text(filterSummary).font(.footnote).foregroundStyle(.secondary)
                            Spacer()
                            Button("Clear") { filter = JobsFilter() }.font(.footnote)
                        }
                    }
                }
                ForEach(visible) { job in
                    NavigationLink(value: job.id) { JobRow(job: job) }
                }
            }
            .werkBackground()
            .overlay { emptyState }
            .navigationTitle("Jobs")
            .navigationBarTitleDisplayMode(.large)
            .searchable(text: $search, prompt: "Search jobs")
            .refreshable {
                await app.sync()
                if filter.isActive { try? await app.fetchJobs(matching: filter) }
            }
            .navigationDestination(for: String.self) { JobDetailView(jobId: $0) }
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showingFilter = true
                    } label: {
                        Label(filter.isActive ? "Filter (\(filter.activeCount))" : "Filter",
                              systemImage: filter.isActive
                                ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                    }
                    .accessibilityLabel(filter.isActive ? "Filter, \(filter.activeCount) on" : "Filter")
                }
            }
            .sheet(isPresented: $showingFilter) { FilterSheet(filter: $filter) }
            .onChange(of: filter) { _, new in
                // Ask the server too, in case sync hasn't brought every match yet.
                if new.isActive { Task { try? await app.fetchJobs(matching: new) } }
            }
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

    @ViewBuilder private var emptyState: some View {
        if visible.isEmpty {
            if !search.isEmpty {
                ContentUnavailableView.search(text: search)
            } else if filter.isActive {
                ContentUnavailableView {
                    Label("No jobs match", systemImage: "line.3.horizontal.decrease.circle")
                } description: {
                    Text("Try a different area or a lower minimum pay.")
                } actions: {
                    Button("Clear Filters") { filter = JobsFilter() }
                }
            } else if app.isSyncing && app.lastSyncedAt == nil {
                ProgressView("Loading jobs…")
            } else if app.lastSyncedAt == nil, app.lastReport?.failure != nil {
                ContentUnavailableView {
                    Label("Can't load jobs", systemImage: "wifi.exclamationmark")
                } description: {
                    Text("Check your connection. Jobs you've seen before stay on this phone.")
                } actions: {
                    Button("Try again") { Task { await app.sync() } }
                }
            } else {
                ContentUnavailableView("No open jobs", systemImage: "briefcase",
                                       description: Text("Pull down to check for new ones."))
            }
        }
    }
}

struct JobRow: View {
    let job: Job

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(job.title).font(.headline)
            PayText(pesewas: job.payPesewas, unit: job.payUnit)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkCopper)
            Text("\(job.area) · \(job.startsAt.jobTime)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            if job.posterVerified { VerifiedBadge() }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
