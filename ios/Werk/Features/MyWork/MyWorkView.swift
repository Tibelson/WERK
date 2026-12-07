import SwiftData
import SwiftUI

struct MyWorkView: View {
    enum Segment: String, CaseIterable, Identifiable {
        case applied = "Applied", upcoming = "Upcoming", completed = "Completed"
        var id: String { rawValue }
    }

    @Environment(AppModel.self) private var app
    @Query(sort: \JobApplication.createdAt, order: .reverse) private var applications: [JobApplication]
    @Query(sort: \Agreement.startsAt) private var agreements: [Agreement]
    @Query private var jobs: [Job]
    @State private var segment: Segment = .applied
    @State private var reporting: Agreement?

    private var titles: [String: String] {
        Dictionary(jobs.map { ($0.id, $0.title) }, uniquingKeysWith: { a, _ in a })
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("Show", selection: $segment) {
                        ForEach(Segment.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
                if let banner = app.offlineBanner {
                    Section { OfflineBanner(text: banner) }
                }
                switch segment {
                case .applied: appliedRows
                case .upcoming: agreementRows(agreements.filter { !$0.isComplete })
                case .completed: agreementRows(agreements.filter(\.isComplete))
                }
            }
            .werkBackground()
            .overlay { emptyState }
            .navigationTitle("My Work")
            .navigationBarTitleDisplayMode(.large)
            .refreshable { await app.sync() }
            .navigationDestination(for: String.self) { AgreementDetailView(agreementId: $0) }
            .sheet(item: $reporting) { ReportSheet(agreement: $0) }
        }
    }

    @ViewBuilder private var appliedRows: some View {
        ForEach(applications) { application in
            let status = application.displayStatus
            let row = VStack(alignment: .leading, spacing: 4) {
                Text(titles[application.jobId] ?? "Job").font(.headline)
                StatusLabel(text: status.text, systemImage: status.icon, tint: status.tint)
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)

            Group {
                if let agreementId = application.agreementId {
                    NavigationLink(value: agreementId) { row }
                } else {
                    row
                }
            }
            .swipeActions {
                if application.syncState == .failed {
                    Button("Remove", role: .destructive) { try? app.outbox.dismiss(application) }
                }
            }
        }
    }

    private func agreementRows(_ list: [Agreement]) -> some View {
        ForEach(list) { agreement in
            NavigationLink(value: agreement.id) { AgreementRow(agreement: agreement) }
                .swipeActions {
                    Button {
                        reporting = agreement
                    } label: {
                        Label("Report", systemImage: "exclamationmark.bubble")
                    }
                    .tint(.werkCharcoal)
                }
        }
    }

    @ViewBuilder private var emptyState: some View {
        switch segment {
        case .applied where applications.isEmpty:
            ContentUnavailableView("No applications yet", systemImage: "paperplane",
                                   description: Text("Jobs you apply for show up here."))
        case .upcoming where agreements.filter({ !$0.isComplete }).isEmpty:
            ContentUnavailableView("Nothing upcoming", systemImage: "calendar",
                                   description: Text("When a poster accepts you, the job appears here."))
        case .completed where agreements.filter(\.isComplete).isEmpty:
            ContentUnavailableView("No completed jobs", systemImage: "checkmark.circle",
                                   description: Text("Jobs both sides confirmed as done appear here."))
        default:
            EmptyView()
        }
    }
}

struct AgreementRow: View {
    let agreement: Agreement

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(agreement.jobTitle).font(.headline)
            PayText(pesewas: agreement.payPesewas, unit: agreement.payUnit)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkCopper)
            Text(agreement.startsAt.jobTime).font(.subheadline).foregroundStyle(.secondary)
            if agreement.hasOpenReport {
                StatusLabel(text: "On hold · report open", systemImage: "exclamationmark.bubble.fill", tint: .werkPending)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
