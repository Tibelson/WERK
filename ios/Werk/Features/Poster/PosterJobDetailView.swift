import SwiftData
import SwiftUI

/// One of the poster's jobs: its terms, the applicants (swipe to accept or
/// decline, or tap for the same choice), and the workers already hired.
struct PosterJobDetailView: View {
    let jobId: String
    @Environment(AppModel.self) private var app
    @Environment(\.modelContext) private var context
    @Query private var jobs: [Job]
    @Query private var applicants: [Applicant]
    @Query private var agreements: [Agreement]
    @State private var model: ApplicantsModel?
    @State private var choosing: Applicant?

    init(jobId: String) {
        self.jobId = jobId
        _jobs = Query(filter: #Predicate<Job> { $0.id == jobId })
        _applicants = Query(filter: #Predicate<Applicant> { $0.jobId == jobId }, sort: \Applicant.appliedAt)
        _agreements = Query(filter: #Predicate<Agreement> { $0.jobId == jobId }, sort: \Agreement.acceptedAt)
    }

    private var waiting: [Applicant] { applicants.filter { $0.status == "pending" } }
    private var decided: [Applicant] { applicants.filter { $0.status != "pending" && $0.status != "accepted" } }

    var body: some View {
        Group {
            if let job = jobs.first {
                list(job)
            } else {
                ContentUnavailableView("Job not found", systemImage: "briefcase")
            }
        }
        .navigationTitle("Job")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.success, trigger: model?.lastAccepted ?? 0)
        .onChange(of: model?.lastAccepted ?? 0) {
            // The job's places-left count changed on the server.
            Task {
                await app.sync()
                try? await app.refreshMyJobs()
            }
        }
        .task {
            if model == nil {
                model = ApplicantsModel(jobId: jobId, api: app.api, engine: app.engine, context: context)
            }
            await model?.load()
        }
    }

    private func list(_ job: Job) -> some View {
        List {
            if let banner = app.offlineBanner {
                Section { OfflineBanner(text: banner) }
            }
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(job.title).font(.title2.weight(.heavy).width(.expanded))
                    PayText(pesewas: job.payPesewas, unit: job.payUnit)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Color.werkCopper)
                    Text("\(job.area) · \(job.startsAt.jobTime)").foregroundStyle(.secondary)
                    Text("\(job.slotsRemaining) of \(job.slots) places left").foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
                .accessibilityElement(children: .combine)
                if let code = job.shortCode { ShortCodeRow(code: code) }
            }

            Section {
                if waiting.isEmpty {
                    Text(model?.isLoading == true ? "Loading applicants…" : "No one is waiting.")
                        .foregroundStyle(.secondary)
                }
                ForEach(waiting) { applicant in
                    Button {
                        choosing = applicant
                    } label: {
                        ApplicantRow(applicant: applicant, busy: model?.busy.contains(applicant.id) == true)
                    }
                    .foregroundStyle(.primary)
                    .disabled(model?.busy.contains(applicant.id) == true)
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) {
                            Task { await model?.reject(applicant) }
                        } label: {
                            Label("Decline", systemImage: "xmark")
                        }
                        .tint(Color.werkDanger)
                        Button {
                            Task { await model?.accept(applicant) }
                        } label: {
                            Label("Accept", systemImage: "checkmark")
                        }
                        .tint(Color.werkOk)
                    }
                }
            } header: {
                Text("Applicants")
            } footer: {
                if let error = model?.error {
                    Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.werkDanger)
                } else if !waiting.isEmpty {
                    Text("Swipe left on an applicant, or tap them, to accept or decline.")
                }
            }

            if !agreements.isEmpty {
                Section("Hired") {
                    ForEach(agreements) { agreement in
                        NavigationLink(value: AgreementRoute(id: agreement.id)) {
                            HiredRow(agreement: agreement, name: name(of: agreement.workerId))
                        }
                    }
                }
            }

            if !decided.isEmpty {
                Section("Declined") {
                    ForEach(decided) { ApplicantRow(applicant: $0, busy: false) }
                }
            }
        }
        .werkBackground()
        .refreshable {
            await app.sync()
            await model?.load()
        }
        .confirmationDialog(choosing?.name ?? "Applicant", isPresented: Binding(
            get: { choosing != nil }, set: { if !$0 { choosing = nil } }
        ), titleVisibility: .visible, presenting: choosing) { applicant in
            Button("Accept") { Task { await model?.accept(applicant) } }
            Button("Decline", role: .destructive) { Task { await model?.reject(applicant) } }
        } message: { _ in
            Text("Accepting shares the agreed pay, time and place with them, and your phone numbers with each other.")
        }
    }

    private func name(of workerId: String) -> String {
        applicants.first { $0.workerId == workerId }?.name ?? "Worker"
    }
}

struct ApplicantRow: View {
    let applicant: Applicant
    let busy: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(applicant.name).font(.headline)
                let badges = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                                          : AnyLayout(HStackLayout(spacing: 12))
                badges {
                    TierBadge(tier: applicant.tier)
                    if let rating = applicant.ratingAvg { StarsText(value: rating).font(.subheadline) }
                }
                Text(applicant.jobsCompleted == 1 ? "1 job completed" : "\(applicant.jobsCompleted) jobs completed")
                    .font(.subheadline).foregroundStyle(.secondary)
                if let message = applicant.message, !message.isEmpty {
                    Text("“\(message)”").font(.subheadline).foregroundStyle(.secondary)
                }
                if applicant.status == "rejected" {
                    StatusLabel(text: "Declined", systemImage: "xmark.circle")
                } else if applicant.status == "withdrawn" {
                    StatusLabel(text: "Withdrew", systemImage: "arrow.uturn.backward.circle")
                }
            }
            Spacer()
            if busy { ProgressView() }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

struct HiredRow: View {
    let agreement: Agreement
    let name: String

    private var progress: (String, String) {
        if agreement.isComplete { return ("Done · both confirmed", "checkmark.circle.fill") }
        if agreement.workerConfirmedAt != nil { return ("Worker says it's done · confirm it", "exclamationmark.circle") }
        return ("Hired", "person.fill.checkmark")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).font(.headline)
            StatusLabel(text: progress.0, systemImage: progress.1, tint: agreement.isComplete ? .green : .werkCopper)
            if agreement.hasOpenReport {
                StatusLabel(text: "On hold · report open", systemImage: "exclamationmark.bubble.fill", tint: .werkPending)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
