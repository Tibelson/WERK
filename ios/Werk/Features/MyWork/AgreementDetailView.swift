import SwiftData
import SwiftUI

/// The frozen terms of an accepted job, and the two-sided steps after it:
/// confirm done, payment declarations, report a problem. WERK records these;
/// it never moves money (AGENTS.md rule 6).
struct AgreementDetailView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @Query private var agreements: [Agreement]
    @Query private var pendingOps: [OutboxOp]
    @State private var confirmingDone = false
    @State private var confirmingPayment = false
    @State private var reporting = false
    @State private var rating = false
    @State private var sent = 0
    @State private var saveError: String?

    init(agreementId: String) {
        _agreements = Query(filter: #Predicate<Agreement> { $0.id == agreementId })
        _pendingOps = Query(filter: #Predicate<OutboxOp> { $0.entityId == agreementId }, sort: \OutboxOp.createdAt)
    }

    var body: some View {
        Group {
            if let agreement = agreements.first {
                form(agreement)
            } else {
                ContentUnavailableView("Agreement not found", systemImage: "doc.text")
            }
        }
        .navigationTitle("Agreement")
        .navigationBarTitleDisplayMode(.inline)
        .sensoryFeedback(.success, trigger: sent)
    }

    private func isWorker(_ a: Agreement) -> Bool {
        app.session?.userId == a.workerId
    }

    private func pending(_ type: String) -> Bool {
        pendingOps.contains { $0.type == type }
    }

    private func form(_ a: Agreement) -> some View {
        Form {
            Section("Terms") {
                Text(a.jobTitle).font(.headline.width(.expanded))
                LabeledContent("Pay") { PayText(pesewas: a.payPesewas, unit: a.payUnit) }
                LabeledContent("When", value: a.startsAt.jobTime)
                if let place = a.locationText { LabeledContent("Where", value: place) }
                if let code = a.shortCode { ShortCodeRow(code: code) }
            }

            Section {
                if let phone = a.contactPhone, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") {
                    Button {
                        openURL(url)
                    } label: {
                        Label(isWorker(a) ? "Call the poster" : "Call the worker", systemImage: "phone")
                    }
                }
                if let place = a.locationText,
                   let url = URL(string: "https://maps.apple.com/?q=\(place.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")") {
                    Button {
                        openURL(url)
                    } label: {
                        Label("Directions", systemImage: "map")
                    }
                }
            }

            Section("Progress") {
                step("You confirmed it's done", done: isWorker(a) ? a.workerConfirmedAt : a.posterConfirmedAt)
                step(isWorker(a) ? "Poster confirmed it's done" : "Worker confirmed it's done",
                     done: isWorker(a) ? a.posterConfirmedAt : a.workerConfirmedAt)
                step("Poster marked as paid", done: a.posterMarkedPaidAt)
                step("Worker confirmed payment received", done: a.workerConfirmedPaidAt)
                if a.hasOpenReport {
                    StatusLabel(text: "On hold · a report is open", systemImage: "exclamationmark.bubble.fill", tint: .werkPending)
                }
            }

            actions(a)

            if !pendingOps.isEmpty {
                Section {
                    ForEach(pendingOps) { op in
                        StatusLabel(text: "\(label(for: op)) · waiting to send", systemImage: "clock.arrow.circlepath", tint: .werkPending)
                    }
                } footer: {
                    Text(SyncCopy.pending)
                }
            }
            if let rejection = a.lastRejection {
                Section {
                    Label("Not accepted: \(SyncCopy.reason(rejection))", systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(Color.werkDanger)
                }
            }
            if let saveError {
                Section { Text(saveError).foregroundStyle(Color.werkDanger) }
            }
        }
        .werkBackground()
        .sheet(isPresented: $reporting) { ReportSheet(agreement: a) }
        .sheet(isPresented: $rating) { RatingSheet(agreement: a, ratingWorker: !isWorker(a)) }
    }

    @ViewBuilder private func actions(_ a: Agreement) -> some View {
        let myConfirmation = isWorker(a) ? a.workerConfirmedAt : a.posterConfirmedAt
        let myPaymentDone = isWorker(a) ? a.workerConfirmedPaidAt : a.posterMarkedPaidAt
        Section {
            if myConfirmation == nil && !pending("COMPLETE") {
                Button {
                    confirmingDone = true
                } label: {
                    Label("Confirm Job Done", systemImage: "checkmark.circle")
                }
                .confirmationDialog("Confirm the job is done?", isPresented: $confirmingDone, titleVisibility: .visible) {
                    Button("Confirm Job Done") { run { try app.outbox.confirmDone(a) } }
                } message: {
                    Text("The job is complete when both of you confirm.")
                }
            }
            if myConfirmation != nil && myPaymentDone == nil && !pending("PAID") {
                Button {
                    confirmingPayment = true
                } label: {
                    Label(isWorker(a) ? "Record payment" : "Mark as paid", systemImage: "banknote")
                }
                .confirmationDialog("Payment", isPresented: $confirmingPayment, titleVisibility: .visible) {
                    if isWorker(a) {
                        Button("I received the payment") { run { try app.outbox.declarePayment(.confirmedReceived, on: a) } }
                        Button("I was not paid", role: .destructive) { run { try app.outbox.declarePayment(.notReceived, on: a) } }
                    } else {
                        Button("I have paid the worker") { run { try app.outbox.declarePayment(.markedPaid, on: a) } }
                    }
                } message: {
                    Text("WERK records what you tell it. It does not move money.")
                }
            }
            if a.isComplete, let stars = a.myRatingStars {
                Label("You rated this job \(stars) of 5", systemImage: "star.fill")
            } else if a.isComplete && a.canRate && !pending("RATE") {
                Button {
                    rating = true
                } label: {
                    Label(isWorker(a) ? "Rate the Poster" : "Rate the Worker", systemImage: "star")
                }
            }
            Button(role: .destructive) {
                reporting = true
            } label: {
                Label("Report a Problem", systemImage: "exclamationmark.bubble")
            }
        }
    }

    private func step(_ title: String, done: Date?) -> some View {
        HStack {
            Image(systemName: done == nil ? "circle" : "checkmark.circle.fill")
                .foregroundStyle(done == nil ? Color.secondary : Color.werkOk)
            Text(title)
            Spacer()
            if let done { Text(done.formatted(date: .abbreviated, time: .shortened)).font(.caption).foregroundStyle(.secondary) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityValue(done == nil ? "Not yet" : "Done")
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

    private func run(_ write: () throws -> Void) {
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
                    Picker("Problem", selection: $type) {
                        ForEach(ReportType.allCases) { Text($0.label).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                Section {
                    TextField("Tell us more (optional)", text: $details, axis: .vertical)
                        .lineLimit(3...6)
                } footer: {
                    Text("A WERK admin reviews every report. Sends automatically when you're back online.")
                }
                if let saveError { Section { Text(saveError).foregroundStyle(Color.werkDanger) } }
            }
            .werkBackground()
            .navigationTitle("Report a Problem")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send") {
                        do {
                            try app.outbox.report(type, details: details, on: agreement)
                            Task { await app.sync() }
                            dismiss()
                        } catch {
                            saveError = "Couldn't save the report on your phone. Try again."
                        }
                    }
                }
            }
        }
    }
}
