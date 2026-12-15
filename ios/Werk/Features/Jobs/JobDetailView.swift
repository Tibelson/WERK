import SwiftData
import SwiftUI

struct JobDetailView: View {
    @Environment(AppModel.self) private var app
    @Query private var jobs: [Job]
    @Query private var applications: [JobApplication]
    @State private var applyError: String?
    @State private var applied = 0

    init(jobId: String) {
        _jobs = Query(filter: #Predicate<Job> { $0.id == jobId })
        _applications = Query(filter: #Predicate<JobApplication> { $0.jobId == jobId },
                              sort: \JobApplication.createdAt, order: .reverse)
    }

    /// The application that counts: anything except one the server refused.
    private var current: JobApplication? { applications.first }

    var body: some View {
        Group {
            if let job = jobs.first {
                content(job)
            } else {
                ContentUnavailableView("Job not found", systemImage: "briefcase",
                                       description: Text("It may have been removed."))
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.success, trigger: applied)
    }

    private func content(_ job: Job) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(job.title).font(.title2.weight(.heavy).width(.expanded))
                    PayText(pesewas: job.payPesewas, unit: job.payUnit)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Color.werkCopper)
                    if job.posterVerified { VerifiedBadge() }
                }
                .padding(.vertical, 4)
                .accessibilityElement(children: .combine)
            }
            Section("Details") {
                LabeledContent("When", value: job.startsAt.jobTime)
                if let minutes = job.durationMinutes {
                    LabeledContent("How long", value: Duration.seconds(minutes * 60)
                        .formatted(.units(allowed: [.hours, .minutes], width: .wide)))
                }
                LabeledContent("Where", value: [job.area, job.landmark].compactMap { $0 }.joined(separator: " · "))
                LabeledContent("Places left", value: "\(job.slotsRemaining) of \(job.slots)")
                LabeledContent("Category", value: job.category.capitalized)
                if let poster = job.posterName { LabeledContent("Posted by", value: poster) }
                if let code = job.shortCode { ShortCodeRow(code: code) }
            }
            if let text = job.jobDescription, !text.isEmpty {
                Section("About the job") { Text(text) }
            }
            if let text = job.requirements, !text.isEmpty {
                Section("You'll need") { Text(text) }
            }
            if job.requiresVerifiedWorker {
                Section {
                    Label("Only verified workers can be accepted for this job.", systemImage: "person.badge.shield.checkmark")
                }
            }
        }
        .werkBackground()
        .safeAreaInset(edge: .bottom) { applyBar(job) }
    }

    @ViewBuilder private func applyBar(_ job: Job) -> some View {
        VStack(spacing: 8) {
            if let current, current.syncState != .failed {
                let status = current.displayStatus
                StatusLabel(text: status.text, systemImage: status.icon, tint: status.tint)
                if current.syncState == .pending {
                    Text(SyncCopy.pending).font(.footnote).foregroundStyle(.secondary)
                }
            } else {
                if let current, current.syncState == .failed {
                    let status = current.displayStatus
                    StatusLabel(text: status.text, systemImage: status.icon, tint: status.tint)
                }
                if let applyError {
                    Text(applyError).font(.footnote).foregroundStyle(Color.werkDanger)
                }
                Button {
                    apply(job)
                } label: {
                    Text("Apply")
                }
                .buttonStyle(.werkPrimary)
                .disabled(job.status != "open" || job.slotsRemaining == 0)
            }
        }
        .multilineTextAlignment(.center)
        .padding()
        .frame(maxWidth: .infinity)
        .background(.bar)
    }

    private func apply(_ job: Job) {
        do {
            if let failed = current, failed.syncState == .failed { try app.outbox.dismiss(failed) }
            try app.outbox.apply(toJob: job.id)
            applyError = nil
            applied += 1
            Task { await app.sync() }
        } catch {
            applyError = "Couldn't save your application on this phone. Try again."
        }
    }
}
