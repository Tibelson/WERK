import SwiftData
import SwiftUI

@main
struct WerkApp: App {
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

    var body: some View {
        if app.session == nil {
            SignInView()
        } else {
            TabView {
                JobsView()
                    .tabItem { Label("Jobs", systemImage: "briefcase") }
                MyWorkView()
                    .tabItem { Label("My Work", systemImage: "checklist") }
                ProfileView()
                    .tabItem { Label("Profile", systemImage: "person.crop.circle") }
            }
        }
    }
}
