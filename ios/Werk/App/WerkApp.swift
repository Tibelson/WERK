import SwiftData
import SwiftUI

@main
struct WerkApp: App {
    @UIApplicationDelegateAdaptor(WerkAppDelegate.self) private var delegate
    @State private var app = AppModel.live()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        WerkTheme.applyNavigationBarAppearance()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .tint(.werkCopper)
                .preferredColorScheme(.dark)
                .task { app.start() }
        }
        .modelContainer(app.container)
        .onChange(of: scenePhase) { _, phase in
            // Foreground is the one sync trigger iOS always delivers.
            if phase == .active { Task { await app.sync() } }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var app
    /// Cold launch only: the brand animation plays once per process.
    @State private var showLaunch = true

    var body: some View {
        ZStack {
            content
            if showLaunch {
                LaunchView {
                    withAnimation(.easeOut(duration: 0.3)) { showLaunch = false }
                }
                .transition(.opacity)
                .zIndex(1)
            }
        }
    }

    @ViewBuilder private var content: some View {
        if app.session == nil {
            SignInView()
        } else {
            MainTabs(isPoster: app.isPoster)
        }
    }
}

/// apple.md §4. Workers: Jobs · My Work · Alerts · Profile. Posters: My Jobs
/// · Alerts · Profile (their hires live under each job). Agent mode is
/// Android-only by design.
struct MainTabs: View {
    let isPoster: Bool
    @Query(filter: #Predicate<AlertItem> { !$0.isRead }) private var unread: [AlertItem]

    var body: some View {
        TabView {
            if isPoster {
                MyJobsView()
                    .tabItem { Label("My Jobs", systemImage: "briefcase") }
            } else {
                JobsView()
                    .tabItem { Label("Jobs", systemImage: "briefcase") }
                MyWorkView()
                    .tabItem { Label("My Work", systemImage: "checklist") }
            }
            AlertsView()
                .tabItem { Label("Alerts", systemImage: "bell") }
                .badge(unread.count)
            ProfileView()
                .tabItem { Label("Profile", systemImage: "person.crop.circle") }
        }
    }
}
