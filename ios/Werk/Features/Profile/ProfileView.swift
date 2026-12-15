import SwiftData
import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @Query private var outbox: [OutboxOp]
    @Query private var profiles: [UserProfile]
    @State private var confirmingSignOut = false
    @State private var editing = false
    @State private var verifying = false
    @State private var loadError: String?
    @State private var confirmingDelete = false
    @State private var isDeleting = false
    @State private var deleteError: String?
    @State private var deleteFailed = 0

    private var profile: UserProfile? {
        profiles.first { $0.id == app.session?.userId }
    }

    var body: some View {
        NavigationStack {
            Form {
                header
                about
                verification
                syncSection
                #if DEBUG
                Section("Development") {
                    LabeledContent("Server", value: app.api.baseURL.absoluteString)
                }
                #endif
                signOut
                deleteAccount
            }
            .werkBackground()
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Edit") { editing = true }
                        .disabled(profile == nil)
                }
            }
            .refreshable { await reload() }
            .task { if profile == nil { await reload() } }
            .sheet(isPresented: $editing) {
                if let profile { ProfileEditView(profile: profile, isWorker: !app.isPoster) }
            }
            .sheet(isPresented: $verifying) { VerificationView() }

        }
    }

    private func reload() async {
        do {
            try await app.refreshProfile()
            loadError = nil
        } catch {
            loadError = profile == nil ? "Can't load your profile. Check your connection." : nil
        }
    }

    @ViewBuilder private var header: some View {
        Section {
            VStack(alignment: .leading, spacing: 6) {
                Text(profile?.name ?? "Add your name")
                    .font(.title2.weight(.heavy).width(.expanded))
                    .foregroundStyle(profile?.name == nil ? .secondary : .primary)
                if let session = app.session {
                    Text(PhoneMask.mask(session.phone)).foregroundStyle(.secondary)
                        .accessibilityLabel("Phone number ending \(session.phone.suffix(3))")
                }
                TierBadge(tier: profile?.tier ?? .phone)
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
            if let loadError {
                Label(loadError, systemImage: "wifi.exclamationmark").foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder private var about: some View {
        if let profile {
            Section("About") {
                LabeledContent("Using WERK to", value: app.isPoster ? "Get help" : "Find work")
                LabeledContent("Area", value: profile.area ?? "Not set")
                if !app.isPoster {
                    LabeledContent("Kinds of work",
                                   value: profile.categories.isEmpty ? "Not set"
                                       : profile.categories.map(\.capitalized).joined(separator: ", "))
                    if let bio = profile.bio, !bio.isEmpty {
                        Text(bio).foregroundStyle(.secondary)
                    }
                }
                LabeledContent("Jobs completed", value: "\(profile.jobsCompleted)")
                LabeledContent("Rating") {
                    if let rating = profile.ratingAvg { StarsText(value: rating) } else { Text("No ratings yet") }
                }
            }
        }
    }

    @ViewBuilder private var verification: some View {
        Section {
            switch profile?.tier ?? .phone {
            case .phone:
                Button {
                    verifying = true
                } label: {
                    Label("Verify your ID", systemImage: "person.text.rectangle")
                }
            case .idSubmitted:
                Label("We're checking your ID. This usually takes a day.", systemImage: "clock")
            case .idVerified:
                Label("Your ID is verified.", systemImage: "checkmark.seal.fill")
            }
        } header: {
            Text("Verification")
        } footer: {
            if (profile?.tier ?? .phone) == .phone {
                Text(app.isPoster
                     ? "Verified posters get a badge workers can trust."
                     : "Verified workers can be hired for jobs that need a verified worker.")
            }
        }
    }

    private var syncSection: some View {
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
    }

    private var signOut: some View {
        Section {
            Button("Sign Out", role: .destructive) { confirmingSignOut = true }
        }
        // On the Section: anchored to the Button inside it, the dialog never
        // appeared once this Form also had sheets (iOS 26).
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

extension ProfileView {
    /// App Store 5.1.1(v): the account can be deleted in the app. What goes
    /// and what stays follows `DELETE /v1/me` in openapi.yaml.
    fileprivate var deleteAccount: some View {
        Section {
            Button(role: .destructive) {
                deleteError = nil
                confirmingDelete = true
            } label: {
                HStack {
                    Text("Delete Account")
                    Spacer()
                    if isDeleting { ProgressView() }
                }
            }
            .disabled(isDeleting || !app.isConnected)
            if let deleteError {
                Label(deleteError, systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(Color.werkDanger)
            }
        } footer: {
            Text(app.isConnected
                 ? "Permanently erases your account. You'll be asked to confirm."
                 : "You're offline. Deleting your account needs a connection.")
        }
        .sensoryFeedback(.error, trigger: deleteFailed)
        // On the Section, like Sign Out: see the note there.
        .confirmationDialog("Delete your WERK account?", isPresented: $confirmingDelete, titleVisibility: .visible) {
            Button("Delete Account", role: .destructive) { Task { await performDelete() } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("""
                Erased: your phone number, name, area, bio, skills, ID photos and details, and this phone's \
                notifications. Your open jobs are cancelled and pending applications withdrawn.

                Kept: finished jobs, payment records, reports and ratings, because the other person relies on \
                them. They show "Deleted user", never your number.

                This can't be undone. You can sign up again later with the same number as a new account.
                """)
        }
    }

    private func performDelete() async {
        isDeleting = true
        defer { isDeleting = false }
        do {
            // On success the session ends and the app returns to sign-in.
            try await app.deleteAccount()
        } catch {
            deleteError = AppModel.deleteAccountFailure(error)
            deleteFailed += 1
        }
    }
}

struct ProfileEditView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var model: ProfileEditModel
    @State private var saved = 0

    init(profile: UserProfile, isWorker: Bool) {
        _model = State(initialValue: ProfileEditModel(name: profile.name, area: profile.area,
                                                      categories: profile.categories, bio: profile.bio,
                                                      isWorker: isWorker))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Name") {
                    TextField("Your name", text: $model.name)
                        .textContentType(.name)
                }
                Section {
                    TextField("e.g. Adum, Kumasi", text: $model.area)
                        .textContentType(.addressCity)
                } header: {
                    Text("Area")
                } footer: {
                    Text("Your area, not your address. Nobody sees where you live.")
                }
                if model.isWorker {
                    Section {
                        ForEach(JobCategory.allCases) { category in
                            let selected = model.categories.contains(category.rawValue)
                            Button {
                                model.toggle(category)
                            } label: {
                                HStack {
                                    Text(category.label).foregroundStyle(.primary)
                                    Spacer()
                                    if selected { Image(systemName: "checkmark").foregroundStyle(Color.werkCopper) }
                                }
                                .frame(minHeight: 44)
                                .contentShape(Rectangle())
                            }
                            // Plain, so the row reads as a choice (white text,
                            // copper tick), like Settings, not as a copper link.
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(selected ? .isSelected : [])
                        }
                    } header: {
                        Text("Kinds of work")
                    } footer: {
                        Text("Choose up to \(ProfileEditModel.maxCategories). \(model.categories.count) chosen.")
                    }
                    Section {
                        TextField("A line about your experience", text: $model.bio, axis: .vertical)
                            .lineLimit(3...6)
                    } header: {
                        Text("Bio")
                    } footer: {
                        Text("\(model.bio.count) of \(ProfileEditModel.bioLimit) characters")
                            .foregroundStyle(model.bio.count > ProfileEditModel.bioLimit ? .red : .secondary)
                    }
                }
                if let error = model.error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.werkDanger) }
                }
            }
            .werkBackground()
            .navigationTitle("Edit Profile")
            .navigationBarTitleDisplayMode(.inline)
            .sensoryFeedback(.success, trigger: saved)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if model.isSaving {
                        ProgressView()
                    } else {
                        Button("Save") {
                            Task {
                                if await model.save(using: { try await app.updateProfile($0) }) {
                                    saved += 1
                                    dismiss()
                                }
                            }
                        }
                        .disabled(!model.hasChanges || model.problem != nil)
                    }
                }
            }
        }
    }
}
