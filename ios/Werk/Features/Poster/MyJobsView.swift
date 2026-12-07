import SwiftData
import SwiftUI

/// The poster's home: their jobs, newest start first, with the toolbar +
/// to post another (HIG: not a floating button).
struct MyJobsView: View {
    @Environment(AppModel.self) private var app
    @Query(sort: \Job.startsAt, order: .reverse) private var allJobs: [Job]
    @Query private var applications: [JobApplication]
    @State private var posting = false
    @State private var loadError: String?

    private var jobs: [Job] {
        guard let me = app.session?.userId else { return [] }
        return allJobs.filter { $0.posterId == me }
    }

    private func newApplicants(_ job: Job) -> Int {
        applications.filter { $0.jobId == job.id && $0.status == "pending" && $0.workerId != app.session?.userId }.count
    }

    var body: some View {
        NavigationStack {
            List {
                if let banner = app.offlineBanner {
                    Section { OfflineBanner(text: banner) }
                }
                ForEach(jobs) { job in
                    NavigationLink(value: JobRoute(id: job.id)) {
                        PosterJobRow(job: job, waiting: newApplicants(job))
                    }
                }
            }
            .werkBackground()
            .overlay { emptyState }
            .navigationTitle("My Jobs")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        posting = true
                    } label: {
                        Label("Post a Job", systemImage: "plus")
                    }
                }
            }
            .refreshable { await reload() }
            .task { await reload() }
            .navigationDestination(for: JobRoute.self) { PosterJobDetailView(jobId: $0.id) }
            .navigationDestination(for: AgreementRoute.self) { AgreementDetailView(agreementId: $0.id) }
            .sheet(isPresented: $posting) { PostJobView() }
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

    @ViewBuilder private var emptyState: some View {
        if jobs.isEmpty {
            if let loadError, app.lastSyncedAt == nil {
                ContentUnavailableView {
                    Label("Can't load your jobs", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(loadError)
                } actions: {
                    Button("Try again") { Task { await reload() } }
                }
            } else {
                ContentUnavailableView {
                    Label("No jobs posted yet", systemImage: "briefcase")
                } description: {
                    Text("Post a job and workers nearby can apply.")
                } actions: {
                    Button("Post a Job") { posting = true }
                        .buttonStyle(.werkPrimary)
                }
            }
        }
    }
}

struct PosterJobRow: View {
    let job: Job
    let waiting: Int

    private var status: (text: String, icon: String) {
        switch job.status {
        case "open": ("Open · \(job.slotsRemaining) of \(job.slots) places left", "circle.dotted")
        case "filled": ("Filled", "person.3.fill")
        case "in_progress": ("In progress", "hammer")
        case "completed": ("Completed", "checkmark.circle")
        case "cancelled": ("Cancelled", "xmark.circle")
        default: (job.status.capitalized, "circle")
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(job.title).font(.headline)
            Text("\(job.area) · \(job.startsAt.jobTime)").font(.subheadline).foregroundStyle(.secondary)
            StatusLabel(text: status.text, systemImage: status.icon)
            if waiting > 0 {
                StatusLabel(text: waiting == 1 ? "1 applicant waiting" : "\(waiting) applicants waiting",
                            systemImage: "person.badge.clock", tint: .werkCopper)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
