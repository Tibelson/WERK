import SwiftData
import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @Query private var outbox: [OutboxOp]
    @State private var confirmingSignOut = false

    var body: some View {
        NavigationStack {
            Form {
                if let session = app.session {
                    Section("Account") {
                        LabeledContent("Phone", value: PhoneMask.mask(session.phone))
                        LabeledContent("Using WERK to", value: session.role == "poster" ? "Get help" : "Find work")
                    }
                }
                Section {
                    let online = app.isConnected && !app.isServerUnreachable
                    HStack {
                        Text("Network")
                        Spacer()
                        StatusLabel(text: online ? "Online" : (app.isConnected ? "Can't reach WERK" : "Offline"),
                                    systemImage: online ? "wifi" : "wifi.slash",
                                    tint: online ? .secondary : .werkPending)
                    }
                    .accessibilityElement(children: .combine)
                    LabeledContent("Last updated",
                                   value: app.lastSyncedAt?.formatted(date: .abbreviated, time: .shortened) ?? "Never")
                    LabeledContent("Waiting to send", value: "\(outbox.count)")
                    Button {
                        Task { await app.sync() }
                    } label: {
                        HStack {
                            Label("Sync now", systemImage: "arrow.triangle.2.circlepath")
                            Spacer()
                            if app.isSyncing { ProgressView() }
                        }
                    }
                    .disabled(app.isSyncing)
                } header: {
                    Text("Sync")
                } footer: {
                    if case .server(let message)? = app.lastReport?.failure {
                        Text("Last sync failed: \(message)")
                    }
                }
                #if DEBUG
                Section("Development") {
                    LabeledContent("Server", value: app.api.baseURL.absoluteString)
                }
                #endif
                Section {
                    Button("Sign Out", role: .destructive) { confirmingSignOut = true }
                        .confirmationDialog("Sign out of WERK?", isPresented: $confirmingSignOut, titleVisibility: .visible) {
                            Button("Sign Out", role: .destructive) { Task { await app.signOut() } }
                    } message: {
                        if outbox.isEmpty {
                            Text("Your jobs and applications will be removed from this phone.")
                        } else {
                            Text("\(outbox.count) action(s) haven't been sent yet. Signing out deletes them.")
                        }
                    }
                }
            }
            .werkBackground()
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.large)
        }
    }
}
