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
    var detail: String { self == .worker ? "Find short jobs and get hired." : "Post jobs and hire workers." }
    var icon: String { self == .worker ? "magnifyingglass" : "person.2.fill" }
}

struct SignInView: View {
    @Environment(AppModel.self) private var app
    @State private var model = SignInModel()
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            WerkPage(spacing: 24) {
                switch model.step {
                case .phone: PhoneStep(model: model, focused: $focused)
                case .code: CodeStep(model: model, focused: $focused)
                }
            }
            // Pinned: the keyboard and small phones would hide it at the end of the page.
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if model.step == .phone {
                    WerkBottomBar {
                        SubmitButton(title: "Send code", isWorking: model.isWorking, isEnabled: model.phone != nil) {
                            focused = false
                            Task { await model.requestCode(using: app) }
                        }
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if model.step == .code {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { model.step = .phone; model.error = nil } label: {
                            Label("Change number", systemImage: "chevron.left").labelStyle(.titleAndIcon)
                        }
                    }
                }
            }
            // The code step focuses its own field. The phone step is NOT
            // pre-focused: a user's first tap on an already-focused field opens the
            // Select/AutoFill edit menu, and their next tap (on Send code) only
            // closes it — the "first tap" bug.
            .onChange(of: model.step) { _, step in if step == .phone { focused = false } }
        }
    }
}

// MARK: Steps

private struct PhoneStep: View {
    @Bindable var model: SignInModel
    var focused: FocusState<Bool>.Binding

    var body: some View {
        BrandLockup()
        RolePicker(selection: $model.role)
        VStack(alignment: .leading, spacing: 12) {
            StepTitle(text: "What's your number?")
            PhoneField(number: $model.localNumber, focused: focused)
            if let error = model.error { ErrorLine(text: error) }
            Hint(text: "We'll text you a 6-digit code. Short jobs near you, paid the way you agree.")
        }
    }
}

private struct CodeStep: View {
    @Environment(AppModel.self) private var app
    @Bindable var model: SignInModel
    var focused: FocusState<Bool>.Binding

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            StepTitle(text: "Enter the code")
            if let phone = model.phone {
                Text("Sent to \(PhoneMask.mask(phone))").font(.subheadline).foregroundStyle(Color.werkMuted)
            }
        }
        VStack(alignment: .leading, spacing: 12) {
            CodeField(code: $model.code, focused: focused)
            if let error = model.error { ErrorLine(text: error) }
        }
        // At once, so SMS-code autofill is offered without a tap.
        .task { await focused.takeFocus() }
        #if DEBUG
        if let devCode = model.devCode {
            TintedCard(title: "Development build", icon: "hammer.fill") {
                Text("No SMS is sent here. Your code is \(devCode).").font(.subheadline).foregroundStyle(Color.werkInk)
                Button("Use this code") { model.code = devCode }.buttonStyle(.werkSecondary)
            }
        }
        #endif
        VStack(spacing: WerkMetrics.gap) {
            SubmitButton(title: "Sign in", isWorking: model.isWorking, isEnabled: model.codeIsComplete) {
                focused.wrappedValue = false
                Task { await model.verify(using: app) }
            }
            Button("Send a new code") { Task { await model.requestCode(using: app) } }
                .buttonStyle(.werkSecondary)
                .disabled(model.isWorking)
        }
    }
}

// MARK: Fields

private struct PhoneField: View {
    @Binding var number: String
    var focused: FocusState<Bool>.Binding

    var body: some View {
        HStack(spacing: 10) {
            // Ink, so the grey example beside it reads as an example.
            Text("+233").foregroundStyle(Color.werkInk)
            TextField("24 123 4567", text: $number, prompt: Text("24 123 4567").foregroundStyle(Color.werkMuted))
                .foregroundStyle(Color.werkInk)
                .keyboardType(.phonePad)
                .textContentType(.telephoneNumber)
                .focused(focused)
                .accessibilityLabel("Mobile number")
        }
        .font(.title3.monospacedDigit())
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
        .frame(minHeight: 58)
        .fieldOutline(isActive: focused.wrappedValue)
        .contentShape(Rectangle())
        .onTapGesture { focused.wrappedValue = true }
    }
}

/// Six boxes drawn behind one real text field, whose own text is clear: SMS
/// autofill, paste and VoiceOver get the single field they expect.
private struct CodeField: View {
    @Binding var code: String
    var focused: FocusState<Bool>.Binding

    private static let length = 6

    var body: some View {
        ZStack {
            boxes
                .accessibilityHidden(true)
                .allowsHitTesting(false)
            TextField("Code from SMS", text: $code, prompt: Text(verbatim: ""))
                .foregroundStyle(.clear)
                .tint(.clear)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .focused(focused)
                .accessibilityLabel("Code from SMS")
                .padding(.horizontal, 18)
        }
        .font(.title2.weight(.semibold).monospacedDigit())
        .contentShape(Rectangle())
        .onTapGesture { focused.wrappedValue = true }
        .onChange(of: code) { _, typed in
            let digits = String(typed.filter { $0.isASCII && $0.isNumber }.prefix(Self.length))
            if digits != typed { code = digits }
        }
    }

    private var boxes: some View {
        let digits = Array(code.prefix(Self.length))
        return HStack(spacing: 8) {
            ForEach(0..<Self.length, id: \.self) { index in
                Text(index < digits.count ? String(digits[index]) : " ")
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                    .foregroundStyle(Color.werkInk)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, minHeight: 58)
                    // The next box to fill stands in for the caret.
                    .fieldOutline(isActive: focused.wrappedValue && index == digits.count)
            }
        }
    }
}

private extension View {
    /// Grey at rest, ink while it takes the typing.
    func fieldOutline(isActive: Bool) -> some View {
        overlay {
            RoundedRectangle(cornerRadius: WerkMetrics.buttonRadius)
                .strokeBorder(isActive ? Color.werkInk : Color.werkField, lineWidth: isActive ? 2 : 1)
        }
    }
}

// MARK: Role

private struct RolePicker: View {
    @Binding var selection: SignInRole
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: WerkMetrics.gap))
                                                  : AnyLayout(HStackLayout(spacing: WerkMetrics.gap))
        VStack(alignment: .leading, spacing: 12) {
            Text("I want to")
                .font(.headline)
                .foregroundStyle(Color.werkInk)
                .accessibilityAddTraits(.isHeader)
            layout {
                ForEach(SignInRole.allCases) { role in
                    RoleCard(role: role, isSelected: role == selection) { selection = role }
                }
            }
            // Cards in a row share the tallest one's height.
            .fixedSize(horizontal: false, vertical: true)
            Hint(text: "Already have an account? Your role stays as it is.")
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

private struct RoleCard: View {
    let role: SignInRole
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .top) {
                    CircleIcon(systemImage: role.icon, size: 40)
                    Spacer(minLength: 8)
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .font(.title3)
                        .foregroundStyle(isSelected ? Color.werkInk : Color.werkField)
                        .accessibilityHidden(true)
                }
                .padding(.bottom, 6)
                Text(role.label).font(.headline).foregroundStyle(Color.werkInk)
                Text(role.detail).font(.footnote).foregroundStyle(Color.werkMuted)
            }
            .multilineTextAlignment(.leading)
            .frame(maxHeight: .infinity, alignment: .top)
            .werkCard()
            .overlay {
                if isSelected {
                    RoundedRectangle(cornerRadius: WerkMetrics.cardRadius).strokeBorder(Color.werkInk, lineWidth: 2)
                }
            }
        }
        .buttonStyle(.werkCard)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

// MARK: Pieces both steps use

private struct StepTitle: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.title2.bold())
            .foregroundStyle(Color.werkInk)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }
}

private struct Hint: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(Color.werkMuted)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct ErrorLine: View {
    let text: String

    var body: some View {
        StatusLabel(text: text, systemImage: "exclamationmark.triangle.fill", tone: .danger)
    }
}

/// The step's one primary action.
private struct SubmitButton: View {
    let title: String
    let isWorking: Bool
    let isEnabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Text(title)
                if isWorking { ProgressView() }
            }
        }
        .buttonStyle(.werkPrimary)
        .disabled(!isEnabled || isWorking)
    }
}
