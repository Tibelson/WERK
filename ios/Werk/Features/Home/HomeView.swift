import SwiftData
import SwiftUI

/// The first screen for both roles: who you are, what you've earned or paid,
/// the job that matters now, then jobs to open.
struct HomeView: View {
    @Environment(AppModel.self) private var app
    @Environment(TabRouter.self) private var router
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.modelContext) private var context

    /// Nothing has arrived yet and nothing has failed.
    private var isFirstSync: Bool { app.lastSyncedAt == nil && (app.isSyncing || app.lastReport?.failure == nil) }

    var body: some View {
        NavigationStack(path: router.path(for: .home)) {
            WerkPage(spacing: 20) {
                HomeHeader()
                if let banner = app.offlineBanner { OfflineBanner(text: banner) }
                if app.isPoster {
                    PosterHome(now: app.now, isLoading: isFirstSync)
                } else {
                    WorkerHome(now: app.now, isLoading: isFirstSync)
                }
            }
            .werkRefreshable { await app.sync() }
            // With no navigation bar, the ink card would scroll under the clock.
            .safeAreaInset(edge: .top, spacing: 0) {
                Color.clear.frame(height: 0).background(Color.werkPage)
            }
            .werkTabBarSpace()
            .navigationTitle("Home")
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: AlertsRoute.self) { _ in AlertsView() }
            // Opening a job settles its alerts, however it was opened (VoiceOver
            // and Switch Control never touch the card itself).
            .navigationDestination(for: AgreementRoute.self) { route in
                AgreementDetailView(agreementId: route.id).onAppear { markAlertsRead(about: route.id) }
            }
            .navigationDestination(for: JobRoute.self) { route in
                Group {
                    if app.isPoster { PosterJobDetailView(jobId: route.id) } else { JobDetailView(jobId: route.id) }
                }
                .onAppear { markAlertsRead(about: route.id) }
            }
            .onChange(of: router.tab) { app.tick() }
            .onChange(of: scenePhase) { _, phase in if phase == .active { app.tick() } }
        }
    }

    private func markAlertsRead(about targetId: String) {
        let unread = FetchDescriptor<AlertItem>(predicate: #Predicate { $0.targetId == targetId && !$0.isRead })
        guard let alerts = try? context.fetch(unread), !alerts.isEmpty else { return }
        for alert in alerts { alert.isRead = true }
        try? context.save()
    }
}
