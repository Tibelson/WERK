import SwiftData
import SwiftUI

/// What changed for this user, derived on the phone from what sync pulled
/// (accepted, not selected, the other side confirmed, marked paid, new
/// applicant). No notifications endpoint; works offline from the cache.
struct AlertsView: View {
    @Environment(AppModel.self) private var app
    @Query(sort: \AlertItem.createdAt, order: .reverse) private var alerts: [AlertItem]
    @Query private var agreements: [Agreement]

    var body: some View {
        NavigationStack {
            List {
                if let banner = app.offlineBanner {
                    Section { OfflineBanner(text: banner) }
                }
                ForEach(alerts) { alert in
                    link(for: alert)
                        .swipeActions(edge: .leading) {
                            if !alert.isRead {
                                Button {
                                    markRead(alert)
                                } label: {
                                    Label("Mark as Read", systemImage: "envelope.open")
                                }
                                .tint(.werkCharcoal)
                            }
                        }
                }
            }
            .werkBackground()
            .overlay {
                if alerts.isEmpty {
                    ContentUnavailableView("No alerts yet", systemImage: "bell",
                                           description: Text(app.isPoster
                                                             ? "New applicants and updates on your hires show up here."
                                                             : "When a poster answers your application, it shows up here."))
                }
            }
            .navigationTitle("Alerts")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Mark All Read") { markAllRead() }
                        .disabled(alerts.allSatisfy(\.isRead))
                }
            }
            .refreshable { await app.sync() }
            // Opening an alert's target marks it read (a tap gesture on the
            // row would stop the link from navigating).
            .navigationDestination(for: AgreementRoute.self) { route in
                AgreementDetailView(agreementId: route.id).onAppear { markRead(target: route.id) }
            }
            .navigationDestination(for: JobRoute.self) { route in
                Group {
                    if app.isPoster { PosterJobDetailView(jobId: route.id) } else { JobDetailView(jobId: route.id) }
                }
                .onAppear { markRead(target: route.id) }
            }
        }
    }

    /// Concrete route types: a type-erased value would match no destination.
    @ViewBuilder private func link(for alert: AlertItem) -> some View {
        let id = alert.targetId
        if agreements.contains(where: { $0.id == id }) {
            NavigationLink(value: AgreementRoute(id: id)) { AlertRow(alert: alert) }
        } else {
            NavigationLink(value: JobRoute(id: id)) { AlertRow(alert: alert) }
        }
    }

    private func markRead(target id: String) {
        for alert in alerts where alert.targetId == id && !alert.isRead { alert.isRead = true }
        try? alerts.first?.modelContext?.save()
    }

    private func markRead(_ alert: AlertItem) {
        guard !alert.isRead else { return }
        alert.isRead = true
        try? alert.modelContext?.save()
    }

    private func markAllRead() {
        for alert in alerts where !alert.isRead { alert.isRead = true }
        try? alerts.first?.modelContext?.save()
    }
}

struct AlertRow: View {
    let alert: AlertItem
    @Environment(\.dynamicTypeSize) private var typeSize

    /// Side by side normally; stacked at accessibility sizes, so the title
    /// isn't squeezed to a word per line by the icon and the "New" capsule.
    private var stacked: Bool { typeSize.isAccessibilitySize }

    private var icon: (name: String, tint: Color) {
        switch alert.kind {
        case .accepted: ("checkmark.circle.fill", .green)
        case .rejected: ("xmark.circle", .secondary)
        case .otherConfirmed: ("checkmark.seal", .werkCopper)
        case .markedPaid, .paymentReceived: ("banknote", .werkCopper)
        case .newApplicant: ("person.badge.plus", .werkCopper)
        }
    }

    var body: some View {
        let outer = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
                            : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        let titleRow = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                               : AnyLayout(HStackLayout(spacing: 8))
        outer {
            Image(systemName: icon.name)
                .font(.title3)
                .foregroundStyle(icon.tint)
                .frame(width: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                titleRow {
                    Text(alert.title).font(.headline)
                        .fixedSize(horizontal: false, vertical: true)
                    if !alert.isRead {
                        Text("New")
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.werkCopper, in: Capsule())
                            .foregroundStyle(Color.werkInk)
                    }
                }
                Text(alert.detail).font(.subheadline).foregroundStyle(.secondary)
                Text(alert.createdAt.formatted(.relative(presentation: .named)))
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
