import SwiftData
import SwiftUI

struct JobsView: View {
    @Environment(AppModel.self) private var app
    @Query(filter: #Predicate<Job> { $0.status == "open" }, sort: \Job.startsAt)
    private var jobs: [Job]
    @State private var search = ""

    private var visible: [Job] {
        let term = search.trimmingCharacters(in: .whitespaces)
        guard !term.isEmpty else { return jobs }
        return jobs.filter {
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
                ForEach(visible) { job in
                    NavigationLink(value: job.id) { JobRow(job: job) }
                }
            }
            .werkBackground()
            .overlay { emptyState }
            .navigationTitle("Jobs")
            .navigationBarTitleDisplayMode(.large)
            .searchable(text: $search, prompt: "Search jobs")
            .refreshable { await app.sync() }
            .navigationDestination(for: String.self) { JobDetailView(jobId: $0) }
        }
    }

    @ViewBuilder private var emptyState: some View {
        if visible.isEmpty {
            if !search.isEmpty {
                ContentUnavailableView.search(text: search)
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
