import SwiftData
import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @Query private var profiles: [UserProfile]
    @State private var editing = false
    @State private var verifying = false
    @State private var loadError: String?

    private var profile: UserProfile? {
        profiles.first { $0.id == app.session?.userId }
    }

    var body: some View {
        NavigationStack {
            WerkPage {
                ProfileHeaderCard(name: profile?.name, phone: app.session?.phone, tier: profile?.tier ?? .phone)
                if let loadError {
                    StatusLabel(text: loadError, systemImage: "wifi.exclamationmark")
                }
                if let profile {
                    ProfileStats(jobsCompleted: profile.jobsCompleted, rating: profile.ratingAvg)
                    AboutCard(profile: profile, isPoster: app.isPoster)
                }
                VerificationCard(tier: profile?.tier ?? .phone, isPoster: app.isPoster) { verifying = true }
                SyncCard()
                #if DEBUG
                TintedCard(title: "Development", icon: "hammer.fill") {
                    DetailRow("Server", app.api.baseURL.absoluteString)
                }
                #endif
                VStack(spacing: WerkMetrics.gap) {
                    SignOutButton()
                    DeleteAccountButton()
                }
                .padding(.top, WerkMetrics.section - WerkMetrics.gap)
            }
            .werkRefreshable { await reload() }
            .werkTabBarSpace()
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("Edit") { editing = true }
                        .disabled(profile == nil)
                }
            }
            .task { if profile == nil { await reload() } }
            .sheet(isPresented: $editing) {
                if let profile { ProfileEditView(profile: profile, isWorker: !app.isPoster) }
            }
            // On the page, not on the card that opens it: sending the ID changes
            // the tier, which replaces that card while the sheet is still open.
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
}

// MARK: Who you are

private struct ProfileHeaderCard: View {
    let name: String?
    let phone: String?
    let tier: VerificationTier
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                                                  : AnyLayout(HStackLayout(alignment: .top, spacing: 14))
        layout {
            Avatar(name: name, size: 64)
            VStack(alignment: .leading, spacing: 4) {
                Text(name ?? "Add your name")
                    .font(.title3.bold())
                    .foregroundStyle(name == nil ? Color.werkMuted : Color.werkInk)
                    .fixedSize(horizontal: false, vertical: true)
                if let phone {
                    Text(PhoneMask.mask(phone))
                        .font(.subheadline)
                        .foregroundStyle(Color.werkMuted)
                        .accessibilityLabel("Phone number ending \(phone.suffix(3))")
                }
                TierBadge(tier: tier).padding(.top, 6)
            }
        }
        .werkCard()
        .accessibilityElement(children: .combine)
    }
}

private struct ProfileStats: View {
    let jobsCompleted: Int
    let rating: Double?
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: WerkMetrics.gap))
                                                  : AnyLayout(HStackLayout(spacing: WerkMetrics.gap))
        layout {
            StatTile(label: "Jobs completed") { Text("\(jobsCompleted)").monospacedDigit() }
            StatTile(label: "Rating") {
                if let rating {
                    StarsText(value: rating)
                } else {
                    Text("New").accessibilityLabel("No ratings yet")
                }
            }
        }
        // Tiles in a row share the tallest one's height.
        .fixedSize(horizontal: false, vertical: true)
    }
}

private struct StatTile<Value: View>: View {
    let label: String
    @ViewBuilder var value: Value

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption).foregroundStyle(Color.werkMuted)
            value.font(.title3.bold()).foregroundStyle(Color.werkInk)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .werkCard()
        .accessibilityElement(children: .combine)
    }
}

private struct AboutCard: View {
    let profile: UserProfile
    let isPoster: Bool

    var body: some View {
        TintedCard(title: "About", icon: "person.fill") {
            DetailRow("Using WERK to", isPoster ? "Get help" : "Find work")
            DetailRow("Area", profile.area ?? "Not set")
            if !isPoster {
                DetailRow("Kinds of work",
                          profile.categories.isEmpty ? "Not set"
                              : profile.categories.map(\.capitalized).joined(separator: ", "))
                if let bio = profile.bio, !bio.isEmpty {
                    Text(bio)
                        .font(.subheadline)
                        .foregroundStyle(Color.werkMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

// MARK: Verification

/// An invitation on ink until the ID is sent, then one quiet line.
private struct VerificationCard: View {
    let tier: VerificationTier
    let isPoster: Bool
    let onStart: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        switch tier {
        case .phone:
            invitation
        case .idSubmitted:
            StatusLabel(text: "We're checking your ID. This usually takes a day.", systemImage: "clock.fill", tone: .pending)
                .werkCard()
        case .idVerified:
            StatusLabel(text: "Your ID is verified.", systemImage: "checkmark.seal.fill", tone: .ok)
                .werkCard()
        }
    }

    private var invitation: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
                                                  : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
        return layout {
            VStack(alignment: .leading, spacing: 6) {
                Text("Verify your ID")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Color.werkOnInk)
                    .accessibilityAddTraits(.isHeader)
                Text(isPoster
                     ? "Verified posters get a badge workers can trust."
                     : "Verified workers can be hired for jobs that need a verified worker.")
                    .font(.subheadline)
                    .foregroundStyle(Color.werkMutedOnInk)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            Button("Start", action: onStart)
                .buttonStyle(.werkPill)
                .accessibilityLabel("Start ID verification")
        }
        .padding(20)
        .background(Color.werkInk, in: .rect(cornerRadius: WerkMetrics.cardRadius))
    }
}

// MARK: Sync

private struct SyncCard: View {
    @Environment(AppModel.self) private var app
    @Query private var outbox: [OutboxOp]

    var body: some View {
        let online = app.isConnected && !app.isServerUnreachable
        TintedCard(title: "Sync", icon: "arrow.triangle.2.circlepath") {
            DetailRow(label: "Network") {
                StatusLabel(text: online ? "Online" : (app.isConnected ? "Can't reach WERK" : "Offline"),
                            systemImage: online ? "wifi" : "wifi.slash",
                            tone: online ? .ok : .pending)
            }
            DetailRow("Last updated", app.lastSyncedAt?.formatted(date: .abbreviated, time: .shortened) ?? "Never")
            DetailRow("Waiting to send", "\(outbox.count)")
            if case .server(let message)? = app.lastReport?.failure {
                StatusLabel(text: "Last sync failed: \(message)", systemImage: "exclamationmark.triangle.fill", tone: .danger)
            }
            Button {
                Task { await app.sync() }
            } label: {
                HStack(spacing: 10) {
                    Text("Sync now")
                    if app.isSyncing { ProgressView() }
                }
            }
            .buttonStyle(.werkSecondary)
            .disabled(app.isSyncing)
        }
    }
}

// MARK: Leaving

private struct SignOutButton: View {
    @Environment(AppModel.self) private var app
    @Query private var outbox: [OutboxOp]
    @State private var isConfirming = false

    var body: some View {
        Button("Sign out") { isConfirming = true }
            .buttonStyle(.werkSecondary)
            .confirmationDialog("Sign out of WERK?", isPresented: $isConfirming, titleVisibility: .visible) {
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

/// App Store 5.1.1(v): the account can be deleted in the app. What goes
/// and what stays follows `DELETE /v1/me` in openapi.yaml.
private struct DeleteAccountButton: View {
    @Environment(AppModel.self) private var app
    @State private var isConfirming = false
    @State private var isDeleting = false
    @State private var error: String?
    @State private var failures = 0

    var body: some View {
        VStack(spacing: 4) {
            Button(role: .destructive) {
                error = nil
                isConfirming = true
            } label: {
                HStack(spacing: 10) {
                    Text("Delete account")
                    if isDeleting { ProgressView() }
                }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(app.isConnected ? Color.werkDanger : Color.werkMuted)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(isDeleting || !app.isConnected)
            .confirmationDialog("Delete your WERK account?", isPresented: $isConfirming, titleVisibility: .visible) {
                Button("Delete Account", role: .destructive) { Task { await delete() } }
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
            if let error {
                StatusLabel(text: error, systemImage: "exclamationmark.triangle.fill", tone: .danger)
            }
            Text(app.isConnected
                 ? "Permanently erases your account. You'll be asked to confirm."
                 : "You're offline. Deleting your account needs a connection.")
                .font(.footnote)
                .foregroundStyle(Color.werkMuted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .sensoryFeedback(.error, trigger: failures)
    }

    private func delete() async {
        isDeleting = true
        defer { isDeleting = false }
        do {
            // On success the session ends and the app returns to sign-in.
            try await app.deleteAccount()
        } catch {
            self.error = AppModel.deleteAccountFailure(error)
            failures += 1
        }
    }
}

// MARK: Edit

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
                    TextField("Your name", text: $model.name, prompt: Text("Your name").foregroundStyle(Color.werkMuted))
                        .textContentType(.name)
                }
                Section {
                    TextField("e.g. Adum, Kumasi", text: $model.area,
                              prompt: Text("e.g. Adum, Kumasi").foregroundStyle(Color.werkMuted))
                        .textContentType(.addressCity)
                } header: {
                    Text("Area")
                } footer: {
                    Text("Your area, not your address. Nobody sees where you live.").foregroundStyle(Color.werkMuted)
                }
                if model.isWorker {
                    Section {
                        WrappingLayout {
                            ForEach(JobCategory.allCases) { category in
                                ChoicePill(title: category.label, icon: category.icon,
                                           isSelected: model.categories.contains(category.rawValue)) {
                                    model.toggle(category)
                                }
                            }
                        }
                        .padding(.vertical, 6)
                    } header: {
                        Text("Kinds of work")
                    } footer: {
                        Text("Choose up to \(ProfileEditModel.maxCategories). \(model.categories.count) chosen.")
                            .foregroundStyle(Color.werkMuted)
                    }
                    Section {
                        TextField("A line about your experience", text: $model.bio,
                                  prompt: Text("A line about your experience").foregroundStyle(Color.werkMuted), axis: .vertical)
                            .lineLimit(3...6)
                    } header: {
                        Text("Bio")
                    } footer: {
                        Text("\(model.bio.count) of \(ProfileEditModel.bioLimit) characters")
                            .foregroundStyle(model.bio.count > ProfileEditModel.bioLimit ? Color.werkDanger : Color.werkMuted)
                    }
                }
                if let error = model.error {
                    Section {
                        StatusLabel(text: error, systemImage: "exclamationmark.triangle.fill", tone: .danger)
                    }
                }
            }
            .werkForm()
            .navigationTitle("Edit profile")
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

/// Left to right, onto a new line when the next one doesn't fit.
private struct WrappingLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let frames = frames(of: subviews, in: proposal.width ?? .infinity)
        return CGSize(width: proposal.width ?? frames.map(\.maxX).max() ?? 0, height: frames.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, frame) in zip(subviews, frames(of: subviews, in: bounds.width)) {
            subview.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                          proposal: ProposedViewSize(width: bounds.width, height: nil))
        }
    }

    private func frames(of subviews: Subviews, in width: CGFloat) -> [CGRect] {
        var origin = CGPoint.zero
        var rowHeight: CGFloat = 0
        return subviews.map { subview in
            let size = subview.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if origin.x > 0, origin.x + size.width > width {
                origin = CGPoint(x: 0, y: origin.y + rowHeight + spacing)
                rowHeight = 0
            }
            defer {
                origin.x += size.width + spacing
                rowHeight = max(rowHeight, size.height)
            }
            return CGRect(origin: origin, size: size)
        }
    }
}
