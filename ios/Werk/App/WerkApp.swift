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
                .tint(.werkInk)
                .preferredColorScheme(.light)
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

/// Workers: Home · Jobs · My Work · Profile. Posters: Home · My Jobs · Profile
/// (their hires live under each job). Alerts open from the bell on Home. Agent
/// mode is Android-only by design.
struct MainTabs: View {
    let isPoster: Bool
    @State private var router = TabRouter()
    @State private var bottomInset: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var tabs: [TabRouter.Tab] { isPoster ? [.home, .jobs, .profile] : [.home, .jobs, .work, .profile] }

    var body: some View {
        @Bindable var router = router
        ZStack {
            TabPages(tabs: tabs) { tab in
                switch tab {
                case .home: HomeView()
                case .jobs: if isPoster { MyJobsView() } else { JobsView() }
                case .work: MyWorkView()
                case .profile: ProfileView()
                }
            }
            bar
        }
        .environment(router)
        .sheet(isPresented: $router.isPostingJob) { PostJobView { router.openJobs() } }
        .task {
            // After the launch animation (about 2 s), so neither slows the other.
            try? await Task.sleep(for: .seconds(2.5))
            await router.warmUp(tabs)
        }
    }

    /// Above the pages, not inside them: it stays put while they change, and
    /// steps aside when one of them opens a detail.
    private var bar: some View {
        VStack {
            Spacer()
            WerkTabBar()
                // Phones with a home button have no inset to keep it off the edge.
                .padding(.bottom, bottomInset > 0 ? 0 : 10)
                .offset(y: router.showsBar || reduceMotion ? 0 : 110)
                .opacity(router.showsBar ? 1 : 0)
                .animation(.spring(duration: 0.38, bounce: 0), value: router.showsBar)
        }
        .frame(maxWidth: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { bottomInset = $0 }
        // The keyboard covers the bar instead of lifting it.
        .ignoresSafeArea(.keyboard, edges: .bottom)
        .allowsHitTesting(router.showsBar)
        .accessibilityHidden(!router.showsBar)
    }
}
