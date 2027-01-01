import SwiftData
import SwiftUI

/// One of the poster's jobs: its terms, the applicants to accept or decline,
/// and how far each hired worker has got.
struct PosterJobDetailView: View {
    let jobId: String
    @Environment(AppModel.self) private var app
    @Environment(\.modelContext) private var context
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Query private var jobs: [Job]
    @Query private var applicants: [Applicant]
    @Query private var agreements: [Agreement]
    @Query private var queued: [OutboxOp]
    @State private var model: ApplicantsModel?
    /// Whose answer went last, so what went wrong is said on their card.
    @State private var answered: String?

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
                page(job)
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

    private func page(_ job: Job) -> some View {
        WerkPage {
            if let banner = app.offlineBanner { OfflineBanner(text: banner) }
            PosterJobHeader(job: job).padding(.bottom, 8)
            details(job)
            applicantsSection(isFull: job.slotsRemaining == 0)
            if !agreements.isEmpty {
                WerkSection(title: "Hired") {
                    ForEach(agreements) { agreement in
                        NavigationLink(value: AgreementRoute(id: agreement.id)) {
                            HiredCard(agreement: agreement, name: name(of: agreement.workerId),
                                      pending: queued.typesByEntity[agreement.id] ?? [])
                        }
                        .buttonStyle(.werkCard)
                    }
                }
            }
            if !decided.isEmpty {
                WerkSection(title: "Declined") {
                    ForEach(decided) { DeclinedApplicantCard(applicant: $0) }
                }
            }
        }
        .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: waiting.map(\.id))
        .werkRefreshable {
            await app.sync()
            await model?.load()
        }
    }

    private func details(_ job: Job) -> some View {
        TintedCard(title: "Job details", icon: "briefcase.fill") {
            DetailRow("When", job.startsAt.jobTime)
            if let minutes = job.durationMinutes { DetailRow("How long", minutes.asDuration) }
            DetailRow("Where", [job.area, job.landmark].compactMap { $0 }.joined(separator: " · "))
            DetailRow("Places left", "\(job.slotsRemaining) of \(job.slots)")
            DetailRow("Kind of work", job.category.capitalized)
        }
    }

    private func applicantsSection(isFull: Bool) -> some View {
        WerkSection(title: "Applicants") {
            if let error = model?.error, !waiting.contains(where: { $0.id == answered }) {
                StatusLabel(text: error, systemImage: "exclamationmark.triangle.fill", tone: .danger)
            }
            if waiting.isEmpty {
                Text(model?.isLoading ?? true ? "Loading applicants…" : "No one is waiting.")
                    .font(.subheadline)
                    .foregroundStyle(Color.werkMuted)
                    .werkCard()
            }
            if isFull, !waiting.isEmpty {
                StatusLabel(text: "All places are filled. You can still decline the others.", systemImage: "person.3.fill")
            }
            ForEach(waiting) { applicant in
                WaitingApplicantCard(applicant: applicant, canAccept: !isFull, isBusy: model?.busy.contains(applicant.id) == true,
                                     error: applicant.id == answered ? model?.error : nil) { answer in
                    answered = applicant.id
                    Task {
                        switch answer {
                        case .accept: await model?.accept(applicant)
                        case .decline:
                            await model?.reject(applicant)
                            // Home and My Jobs count who is waiting.
                            if model?.error == nil { await app.sync() }
                        }
                        if let error = model?.error { AccessibilityNotification.Announcement(error).post() }
                    }
                }
            }
        }
    }

    private func name(of workerId: String) -> String {
        applicants.first { $0.workerId == workerId }?.name ?? "Worker"
    }
}

private struct PosterJobHeader: View {
    let job: Job
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            StackingRow {
                CircleIcon(systemImage: JobCategory.icon(for: job.category), size: 56)
                if let code = job.shortCode {
                    JobCodeLabel(code: code).frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    Spacer(minLength: 0)
                }
                StatusChip(job.posterStatus(now: app.now)).layoutPriority(1)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(job.title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                PayHeadline(pesewas: job.payPesewas, unit: job.payUnit)
            }
            .foregroundStyle(Color.werkInk)
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: Applicants

private struct WaitingApplicantCard: View {
    enum Answer { case accept, decline }

    let applicant: Applicant
    /// False once every place is taken: the server would refuse.
    let canAccept: Bool
    let isBusy: Bool
    let error: String?
    let onAnswer: (Answer) -> Void
    @State private var confirmingAccept = false
    @State private var confirmingDecline = false
    /// The answer on its way, so the spinner shows on the button that was used.
    @State private var sending: Answer?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ApplicantSummary(applicant: applicant)
            StackingRow(spacing: 10) {
                Button { confirmingDecline = true } label: { label("Decline", for: .decline) }
                    .buttonStyle(.werkSecondary)
                    .accessibilityLabel("Decline \(applicant.name)")
                    .confirmationDialog("Decline \(applicant.name)?", isPresented: $confirmingDecline, titleVisibility: .visible) {
                        Button("Decline", role: .destructive) { send(.decline) }
                    }
                Button { confirmingAccept = true } label: { label("Accept", for: .accept) }
                    .buttonStyle(.werkPrimary)
                    .disabled(!canAccept)
                    .accessibilityLabel("Accept \(applicant.name)")
                    .confirmationDialog(applicant.name, isPresented: $confirmingAccept, titleVisibility: .visible) {
                        Button("Accept") { send(.accept) }
                    } message: {
                        Text("Accepting shares the agreed pay, time and place with them, and your phone numbers with each other.")
                    }
            }
            .disabled(isBusy)
            if let error, !isBusy {
                StatusLabel(text: error, systemImage: "exclamationmark.triangle.fill", tone: .danger)
            }
        }
        .werkCard()
    }

    @ViewBuilder private func label(_ title: String, for answer: Answer) -> some View {
        if isBusy, sending == answer { ProgressView() } else { Text(title) }
    }

    private func send(_ answer: Answer) {
        sending = answer
        onAnswer(answer)
    }
}

private struct DeclinedApplicantCard: View {
    let applicant: Applicant

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ApplicantSummary(applicant: applicant, isQuiet: true)
            if applicant.status == "rejected" {
                StatusLabel(text: "Declined", systemImage: "xmark.circle")
            } else if applicant.status == "withdrawn" {
                StatusLabel(text: "Withdrew", systemImage: "arrow.uturn.backward.circle")
            }
        }
        .werkCard()
        .accessibilityElement(children: .combine)
    }
}

/// Who applied: what a poster needs to choose between people.
private struct ApplicantSummary: View {
    let applicant: Applicant
    var isQuiet = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            StackingRow(alignment: .top) {
                Avatar(name: applicant.name, fill: isQuiet ? .werkLine : .werkInk, foreground: isQuiet ? .werkInk : .werkOnInk)
                VStack(alignment: .leading, spacing: 4) {
                    Text(applicant.name).font(.headline).foregroundStyle(Color.werkInk)
                    StackingRow(spacing: 10) {
                        if let rating = applicant.ratingAvg {
                            StarsText(value: rating).fontWeight(.semibold).foregroundStyle(Color.werkInk)
                        }
                        Text(applicant.jobsCompleted == 1 ? "1 job completed" : "\(applicant.jobsCompleted) jobs completed")
                            .foregroundStyle(Color.werkMuted)
                    }
                    .font(.subheadline)
                    TierBadge(tier: applicant.tier).padding(.top, 4)
                }
            }
            if let message = applicant.message, !message.isEmpty {
                Text("“\(message)”").font(.subheadline).foregroundStyle(isQuiet ? Color.werkMuted : .werkInk)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: Hired

private struct HiredCard: View {
    let agreement: Agreement
    let name: String
    let pending: Set<String>
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            StackingRow(alignment: .top) {
                Avatar(name: name == "Worker" ? nil : name)
                // The chip goes under the name: beside it, a long one breaks mid-word.
                VStack(alignment: .leading, spacing: 8) {
                    Text(name)
                        .font(.headline)
                        .foregroundStyle(Color.werkInk)
                        .multilineTextAlignment(.leading)
                    StatusChip(JobProgress.status(of: agreement, isWorker: false, now: app.now, pending: pending))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            StepTracker(steps: JobProgress.steps(for: agreement, isWorker: false))
        }
        .werkCard()
        .accessibilityElement(children: .combine)
    }
}
