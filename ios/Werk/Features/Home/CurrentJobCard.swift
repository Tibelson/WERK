import SwiftUI

/// The tracker card on Home. The whole card opens the agreement, or the job
/// while the worker is still waiting for an answer.
struct CurrentJobCard<Route: Hashable>: View {
    private let route: Route
    private let title: String
    private let code: String?
    private let status: JobStatus
    private let pesewas: Int
    private let unit: PayUnit?
    private let workerName: String?
    private let startsAt: Date
    private let place: String?
    private let steps: [TrackStep]
    @Environment(AppModel.self) private var app

    var body: some View {
        NavigationLink(value: route) {
            VStack(alignment: .leading, spacing: 18) {
                codeAndStatus
                titleAndWorker
                whenAndWhere
                StepTracker(steps: steps)
            }
            .werkCard()
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(.werkCard)
    }

    private var codeAndStatus: some View {
        StackingRow(alignment: .top, spacing: 14) {
            if let code {
                LabeledColumn(label: "Job code", value: code).frame(maxWidth: .infinity, alignment: .leading)
            }
            StatusChip(status).layoutPriority(1)
        }
    }

    private var titleAndWorker: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.headline).foregroundStyle(Color.werkInk)
            PayText(pesewas: pesewas, unit: unit).font(.subheadline.weight(.semibold)).foregroundStyle(Color.werkInk)
            if let workerName {
                Text("Worker: \(workerName)").font(.subheadline).foregroundStyle(Color.werkMuted)
            }
        }
        .multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true)
    }

    private var whenAndWhere: some View {
        StackingRow(alignment: .top, spacing: 14) {
            LabeledColumn(label: "When", value: startsAt.jobDay(now: app.now), detail: startsAt.jobHour)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let place {
                LabeledColumn(label: "Where", value: place)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

extension CurrentJobCard where Route == AgreementRoute {
    /// `job` fills in the area when the agreement has no address yet.
    init(agreement: Agreement, job: Job?, isWorker: Bool, workerName: String? = nil, now: Date, pending: Set<String>) {
        route = AgreementRoute(id: agreement.id)
        title = agreement.jobTitle
        code = agreement.shortCode
        status = JobProgress.status(of: agreement, isWorker: isWorker, now: now, pending: pending)
        pesewas = agreement.payPesewas
        unit = agreement.payUnit
        self.workerName = workerName
        startsAt = agreement.startsAt
        place = agreement.locationText ?? job?.area
        steps = JobProgress.steps(for: agreement, isWorker: isWorker)
    }
}

extension CurrentJobCard where Route == JobRoute {
    init(application: JobApplication, job: Job) {
        route = JobRoute(id: job.id)
        title = job.title
        code = job.shortCode
        status = application.displayStatus
        pesewas = job.payPesewas
        unit = job.payUnit
        workerName = nil
        startsAt = job.startsAt
        place = job.area
        steps = JobProgress.steps(for: application)
    }
}
