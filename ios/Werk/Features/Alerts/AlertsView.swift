import SwiftData
import SwiftUI

/// What changed for this user, derived on the phone from what sync pulled
/// (accepted, not selected, the other side confirmed, marked paid, new
/// applicant). No notifications endpoint; works offline from the cache.
/// Pushed from the bell on Home, whose stack opens the alerts' targets and
/// marks them read.
struct AlertsView: View {
    @Environment(AppModel.self) private var app
    @Query(sort: \AlertItem.createdAt, order: .reverse) private var alerts: [AlertItem]
    @Query private var agreements: [Agreement]

    var body: some View {
        WerkPage {
            if let banner = app.offlineBanner { OfflineBanner(text: banner) }
            if alerts.isEmpty {
                EmptyCard(icon: "bell", title: "No alerts yet",
                          message: app.isPoster
                              ? "New applicants and updates on your hires show up here."
                              : "When a poster answers your application, it shows up here.")
            } else {
                LazyVStack(spacing: WerkMetrics.gap) {
                    ForEach(alerts) { alert in
                        // Mark as read sits beside the link, not inside it, so each is its own button.
                        VStack(spacing: 0) {
                            link(for: alert).buttonStyle(.werkCard)
                            if !alert.isRead {
                                Rectangle().fill(Color.werkLine).frame(height: 1)
                                markReadButton(alert)
                            }
                        }
                        .werkCard(padding: 0)
                    }
                }
            }
        }
        .werkRefreshable { await app.sync() }
        .navigationTitle("Alerts")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Mark all read") { markAllRead() }
                    .disabled(alerts.allSatisfy(\.isRead))
            }
        }
    }

    /// Concrete route types: a type-erased value would match no destination.
    @ViewBuilder private func link(for alert: AlertItem) -> some View {
        let id = alert.targetId
        if agreements.contains(where: { $0.id == id }) {
            NavigationLink(value: AgreementRoute(id: id)) { AlertCard(alert: alert) }
        } else {
            NavigationLink(value: JobRoute(id: id)) { AlertCard(alert: alert) }
        }
    }

    private func markReadButton(_ alert: AlertItem) -> some View {
        Button {
            alert.isRead = true
            try? alert.modelContext?.save()
        } label: {
            Text("Mark as read")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkInk)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Mark as read, \(alert.title)")
    }

    private func markAllRead() {
        for alert in alerts where !alert.isRead { alert.isRead = true }
        try? alerts.first?.modelContext?.save()
    }
}

/// Unread: tinted icon, semibold title, copper dot. Read: all of it quieter.
private struct AlertCard: View {
    let alert: AlertItem
    @Environment(\.dynamicTypeSize) private var typeSize

    private var symbol: (icon: String, tone: StatusTone) {
        switch alert.kind {
        case .accepted: ("checkmark", .ok)
        case .rejected: ("xmark", .neutral)
        case .otherConfirmed: ("checkmark.seal.fill", .info)
        case .markedPaid: ("banknote.fill", .pending)
        case .paymentReceived: ("banknote.fill", .ok)
        case .newApplicant: ("person.badge.plus", .info)
        }
    }

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                                                  : AnyLayout(HStackLayout(alignment: .top, spacing: 12))
        layout {
            CircleIcon(systemImage: symbol.icon, size: 44,
                       fill: alert.isRead ? .werkPage : symbol.tone.fill, foreground: symbol.tone.text)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(alert.title)
                        .font(.body.weight(alert.isRead ? .regular : .semibold))
                        .foregroundStyle(Color.werkInk)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if !alert.isRead {
                        Circle().fill(Color.werkCopper).frame(width: 9, height: 9)
                            .accessibilityElement()
                            .accessibilityLabel("New")
                    }
                }
                Text(alert.detail).font(.subheadline).foregroundStyle(Color.werkMuted)
                Text(alert.createdAt.formatted(.relative(presentation: .named)))
                    .font(.caption).foregroundStyle(Color.werkMuted)
                    .padding(.top, 2)
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
