import SwiftData
import SwiftUI

/// The frozen terms of an accepted job, and the two-sided steps after it:
/// confirm done, payment declarations, report a problem. WERK records these;
/// it never moves money (AGENTS.md rule 6).
struct AgreementDetailView: View {
    @Query private var agreements: [Agreement]

    init(agreementId: String) {
        _agreements = Query(filter: #Predicate<Agreement> { $0.id == agreementId })
    }

    var body: some View {
        Group {
            if let agreement = agreements.first {
                AgreementPage(agreement: agreement)
            } else {
                ContentUnavailableView("Agreement not found", systemImage: "doc.text")
            }
        }
        .navigationTitle("Agreement")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct AgreementPage: View {
    let agreement: Agreement
    @Environment(AppModel.self) private var app
    @Query private var jobs: [Job]
    @Query private var applicants: [Applicant]
    @Query private var pendingOps: [OutboxOp]
    @State private var reporting = false
    @State private var rating = false
    @State private var sent = 0
    @State private var saveError: String?

    init(agreement: Agreement) {
        self.agreement = agreement
        let id = agreement.id, jobId = agreement.jobId, workerId = agreement.workerId
        _jobs = Query(filter: #Predicate<Job> { $0.id == jobId })
        _applicants = Query(filter: #Predicate<Applicant> { $0.jobId == jobId && $0.workerId == workerId })
        _pendingOps = Query(filter: #Predicate<OutboxOp> { $0.entityId == id }, sort: \OutboxOp.createdAt)
    }

    private var isWorker: Bool { app.session?.userId == agreement.workerId }

    private var pending: Set<String> { Set(pendingOps.map(\.type)) }

    private var actions: [NextAction] {
        JobProgress.nextActions(for: agreement, isWorker: isWorker, pending: pending)
    }

    var body: some View {
        WerkPage(spacing: 20) {
            AgreementHeader(agreement: agreement, category: jobs.first?.category,
                            status: JobProgress.status(of: agreement, isWorker: isWorker, now: app.now, pending: pending))
            StepTracker(steps: JobProgress.steps(for: agreement, isWorker: isWorker))
            if agreement.hasOpenReport {
                StatusLabel(text: "On hold · a report is open. A WERK admin will review it.",
                            systemImage: "exclamationmark.bubble.fill", tone: .pending)
            }
            unsent
            AgreementTerms(agreement: agreement)
            contact
            VStack(alignment: .leading, spacing: 4) {
                SectionHeader(title: "Activity")
                TimelineCard(events: JobProgress.timeline(for: agreement, isWorker: isWorker))
            }
            if let stars = agreement.myRatingStars {
                StatusLabel(text: "You rated this job \(stars) of 5", systemImage: "star.fill")
            }
            reportButton
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !actions.isEmpty || saveError != nil {
                WerkBottomBar(error: saveError) {
                    NextSteps(agreement: agreement, isWorker: isWorker, actions: actions, save: save) { rating = true }
                }
            }
        }
        .sheet(isPresented: $reporting) { ReportSheet(agreement: agreement) }
        .sheet(isPresented: $rating) { RatingSheet(agreement: agreement, ratingWorker: !isWorker) }
        .sensoryFeedback(.success, trigger: sent)
    }

    private var contact: some View {
        ContactCard(
            name: isWorker ? jobs.first?.givenPosterName : applicants.first?.givenName,
            fallback: isWorker ? "Your poster" : "Your worker",
            role: isWorker ? "Your poster" : "Your worker",
            phone: agreement.contactPhone
        )
    }

    /// What is still on the phone, and what the server refused.
    @ViewBuilder private var unsent: some View {
        if !pendingOps.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(pendingOps) { op in
                    StatusLabel(text: "\(label(for: op)) · waiting to send", systemImage: "clock.arrow.circlepath", tone: .pending)
                }
                Text(SyncCopy.pending).font(.footnote).foregroundStyle(Color.werkMuted)
            }
        }
        if let rejection = agreement.lastRejection {
            StatusLabel(text: "Not accepted: \(SyncCopy.reason(rejection))",
                        systemImage: "exclamationmark.triangle.fill", tone: .danger)
        }
    }

    private var reportButton: some View {
        Button {
            reporting = true
        } label: {
            Label("Report a problem", systemImage: "exclamationmark.bubble")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkDanger)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func label(for op: OutboxOp) -> String {
        switch op.type {
        case "COMPLETE": "Job done"
        case "PAID": "Payment"
        case "REPORT": "Report"
        case "RATE": "Rating"
        default: op.type.capitalized
        }
    }

    private func save(_ write: () throws -> Void) {
        do {
            try write()
            saveError = nil
            sent += 1
            Task { await app.sync() }
        } catch {
            saveError = "Couldn't save this on your phone. Try again."
        }
    }
}

/// Code and status, then the job and its pay.
private struct AgreementHeader: View {
    let agreement: Agreement
    let category: String?
    let status: JobStatus

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            // The code, its copy button and a long status don't always fit on
            // one line, even below the accessibility text sizes.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    identity.frame(maxWidth: .infinity, alignment: .leading)
                    chip
                }
                VStack(alignment: .leading, spacing: 12) {
                    identity
                    chip
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(agreement.jobTitle)
                    .font(.title2.bold())
                    .foregroundStyle(Color.werkInk)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                PayHeadline(pesewas: agreement.payPesewas, unit: agreement.payUnit)
            }
        }
    }

    private var identity: some View {
        HStack(spacing: 12) {
            CircleIcon(systemImage: JobCategory.icon(for: category), size: 56)
            if let code = agreement.shortCode { JobCodeLabel(code: code) }
        }
    }

    private var chip: some View { StatusChip(status) }
}

private struct AgreementTerms: View {
    let agreement: Agreement
    @Environment(\.openURL) private var openURL

    var body: some View {
        TintedCard(title: "Job details", icon: "doc.text.fill") {
            DetailRow("When", agreement.startsAt.jobTime)
            if let minutes = agreement.durationMinutes { DetailRow("How long", minutes.asDuration) }
            if let place = agreement.locationText {
                DetailRow("Where", place)
                if let url = URL(string: "https://maps.apple.com/?q=\(place.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")") {
                    Button {
                        openURL(url)
                    } label: {
                        Label("Directions", systemImage: "map")
                    }
                    .buttonStyle(.werkSecondary)
                }
            }
        }
    }
}

/// The buttons in the bottom bar. Each dialog hangs on the button that opens
/// it: two on one container silently fail on iOS 26.
private struct NextSteps: View {
    let agreement: Agreement
    let isWorker: Bool
    let actions: [NextAction]
    let save: (() throws -> Void) -> Void
    let onRate: () -> Void
    @Environment(AppModel.self) private var app
    @State private var confirmingDone = false
    @State private var confirmingPayment = false

    var body: some View {
        ForEach(actions, id: \.self) { action in
            let isMain = action == actions.first
            switch action {
            case .confirmDone: confirmDone(isMain)
            case .recordPayment: recordPayment(isMain)
            case .rate: StepButton(title: isWorker ? "Rate the poster" : "Rate the worker", icon: "star", isMain: isMain, action: onRate)
            }
        }
    }

    private func confirmDone(_ isMain: Bool) -> some View {
        StepButton(title: "Confirm job done", icon: "checkmark.circle", isMain: isMain) { confirmingDone = true }
            .confirmationDialog("Confirm the job is done?", isPresented: $confirmingDone, titleVisibility: .visible) {
                Button("Confirm job done") { save { try app.outbox.confirmDone(agreement) } }
            } message: {
                Text("The job is complete when both of you confirm.")
            }
    }

    private func recordPayment(_ isMain: Bool) -> some View {
        StepButton(title: isWorker ? "Record payment" : "Mark as paid", icon: "banknote", isMain: isMain) { confirmingPayment = true }
            .confirmationDialog("Payment", isPresented: $confirmingPayment, titleVisibility: .visible) {
                if isWorker {
                    Button("I received the payment") { save { try app.outbox.declarePayment(.confirmedReceived, on: agreement) } }
                    Button("I was not paid", role: .destructive) { save { try app.outbox.declarePayment(.notReceived, on: agreement) } }
                } else {
                    Button("I have paid the worker") { save { try app.outbox.declarePayment(.markedPaid, on: agreement) } }
                }
            } message: {
                Text("WERK records what you tell it. It does not move money.")
            }
    }
}

/// Ink for the next step, grey for the one after it.
private struct StepButton: View {
    let title: String
    let icon: String
    let isMain: Bool
    let action: () -> Void

    var body: some View {
        if isMain {
            Button(title, systemImage: icon, action: action).buttonStyle(.werkPrimary)
        } else {
            Button(title, systemImage: icon, action: action).buttonStyle(.werkSecondary)
        }
    }
}

struct ReportSheet: View {
    let agreement: Agreement
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var type: ReportType = .noShow
    @State private var details = ""
    @State private var saveError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("What happened?") {
                    // Inline, a picker is a list of rows with a tick on the chosen one.
                    Picker("Problem", selection: $type) {
                        ForEach(ReportType.allCases) { Text($0.label).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                Section {
                    TextField("Tell us more (optional)", text: $details,
                              prompt: Text("Tell us more (optional)").foregroundStyle(Color.werkMuted), axis: .vertical)
                        .lineLimit(3...6)
                } footer: {
                    Text("A WERK admin reviews every report. Sends automatically when you're back online.")
                        .foregroundStyle(Color.werkMuted)
                }
            }
            .werkForm()
            .navigationTitle("Report a problem")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                WerkBottomBar(error: saveError) {
                    Button("Send report", action: send).buttonStyle(.werkPrimary)
                }
            }
        }
    }

    private func send() {
        do {
            try app.outbox.report(type, details: details, on: agreement)
            Task { await app.sync() }
            dismiss()
        } catch {
            saveError = "Couldn't save the report on your phone. Try again."
        }
    }
}
