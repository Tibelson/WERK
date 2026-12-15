import Observation
import SwiftUI

/// Phone number → SMS code. No passwords (auth-otp skill).
@MainActor
@Observable
final class SignInModel {
    enum Step { case phone, code }

    var step: Step = .phone
    /// Only used when the number is new; an existing account keeps its role.
    var role: SignInRole = .worker
    var localNumber = ""
    var code = ""
    var devCode: String?
    var isWorking = false
    var error: String?

    /// Accepts `024 123 4567`, `241234567`, `+233 24…` → `+233241234567`.
    nonisolated static func e164(_ input: String) -> String? {
        var digits = input.filter(\.isNumber)
        if digits.hasPrefix("233"), digits.count == 12 { digits.removeFirst(3) }
        if digits.hasPrefix("0"), digits.count == 10 { digits.removeFirst() }
        guard digits.count == 9 else { return nil }
        return "+233" + digits
    }

    var phone: String? { Self.e164(localNumber) }
    var codeIsComplete: Bool { code.filter(\.isNumber).count == 6 }

    func requestCode(using app: AppModel) async {
        guard let phone else { error = "Enter a Ghana mobile number, e.g. 024 123 4567."; return }
        isWorking = true
        defer { isWorking = false }
        do {
            let response = try await app.requestCode(phone: phone)
            #if DEBUG
            devCode = response.devCode
            #endif
            error = nil
            code = ""
            step = .code
        } catch {
            self.error = Self.message(for: error)
        }
    }

    func verify(using app: AppModel) async {
        guard let phone, codeIsComplete else { return }
        isWorking = true
        defer { isWorking = false }
        do {
            try await app.verify(phone: phone, code: code.filter(\.isNumber), role: role.rawValue)
        } catch {
            self.error = Self.message(for: error)
        }
    }

    static func message(for error: any Error) -> String {
        switch error as? APIError {
        case .offline: "Can't reach WERK. Check your connection and try again."
        case .server(_, "OTP_INVALID", _), .unauthorized: "That code is not correct."
        case .server(_, "OTP_EXPIRED", _): "That code has expired. Ask for a new one."
        case .server(_, "RATE_LIMITED", _): "Too many tries. Wait a minute and try again."
        case .server(_, _, let message?): message
        default: "Something went wrong. Try again."
        }
    }
}

enum SignInRole: String, CaseIterable, Identifiable {
    case worker, poster
    var id: String { rawValue }
    var label: String { self == .worker ? "Find work" : "Get help" }
}

struct SignInView: View {
    @Environment(AppModel.self) private var app
    @State private var model = SignInModel()
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            Form {
                if model.step == .phone {
                    Section {
                        BrandLockup()
                            .padding(.vertical, 24)
                    }
                    .listRowBackground(Color.clear)
                }
                switch model.step {
                case .phone: phoneStep
                case .code: codeStep
                }
                if let error = model.error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(Color.werkDanger)
                    }
                }
            }
            .werkBackground()
            .navigationTitle(model.step == .phone ? "" : "Enter code")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                if model.step == .code {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Change number") { model.step = .phone; model.error = nil }
                    }
                }
            }
            // Focus the code field when that step appears, so SMS-code autofill is
            // offered at once. The phone step is NOT pre-focused: a user's first tap
            // on an already-focused field opens the Select/AutoFill edit menu, and
            // their next tap (on Send code) only closes it — the "first tap" bug.
            .onChange(of: model.step) { _, step in focused = (step == .code) }
        }
    }

    @ViewBuilder private var phoneStep: some View {
        Section {
            HStack {
                Text("+233").foregroundStyle(.secondary)
                TextField("24 123 4567", text: $model.localNumber)
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
                    .focused($focused)
                    .accessibilityLabel("Mobile number")
            }
        } header: {
            Text("Your mobile number")
        } footer: {
            Text("We'll text you a 6-digit code. Short jobs near you, paid the way you agree.")
        }
        Section {
            Picker("I want to", selection: $model.role) {
                ForEach(SignInRole.allCases) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
        } header: {
            Text("I want to")
        } footer: {
            Text(model.role == .worker
                 ? "Find short jobs and get hired."
                 : "Post jobs and hire workers. Already have an account? Your role stays as it is.")
        }
        primary("Send code", enabled: model.phone != nil) {
            await model.requestCode(using: app)
        }
    }

    @ViewBuilder private var codeStep: some View {
        #if DEBUG
        if let devCode = model.devCode {
            Section {
                Label {
                    VStack(alignment: .leading) {
                        Text("Development build").font(.headline)
                        Text("No SMS is sent here. Your code is \(devCode).")
                    }
                } icon: {
                    Image(systemName: "hammer.fill").foregroundStyle(Color.werkCopper)
                }
                Button("Use this code") { model.code = devCode }
            }
            .listRowBackground(Color.werkCopper.opacity(0.16))
        }
        #endif
        Section {
            TextField("6-digit code", text: $model.code)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .font(.title2.monospacedDigit())
                .focused($focused)
                .accessibilityLabel("Code from SMS")
        } footer: {
            if let phone = model.phone {
                Text("Sent to \(PhoneMask.mask(phone)).")
            }
        }
        primary("Sign in", enabled: model.codeIsComplete) {
            await model.verify(using: app)
        }
        Section {
            Button("Send a new code") { Task { await model.requestCode(using: app) } }
                .disabled(model.isWorking)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .listRowBackground(Color.clear)
    }

    /// The step's one primary action: a copper capsule outside the grouped rows.
    private func primary(_ title: String, enabled: Bool, action: @escaping () async -> Void) -> some View {
        Section {
            Button {
                focused = false
                Task { await action() }
            } label: {
                HStack(spacing: 10) {
                    Text(title)
                    if model.isWorking { ProgressView().tint(Color.werkInk) }
                }
            }
            .buttonStyle(.werkPrimary)
            .disabled(!enabled || model.isWorking)
        }
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets())
    }
}
