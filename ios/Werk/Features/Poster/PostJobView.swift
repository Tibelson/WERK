import SwiftData
import SwiftUI

/// Post a job: What · Where · When · Pay · Workers. The form edits a
/// `JobDraft` row, saved on every change; posting needs a connection (the
/// contract has no offline op for it), and the draft waits until then.
struct PostJobView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query private var drafts: [JobDraft]
    @State private var isPosting = false
    @State private var error: String?
    @State private var posted = 0
    /// Shows the new job in My Jobs. Passed in: a sheet doesn't get the router.
    let onPosted: () -> Void

    var body: some View {
        NavigationStack {
            Group {
                if let draft = drafts.first {
                    let problems = PostJobRules.problems(draft)
                    PostJobForm(draft: draft, problems: problems)
                        .safeAreaInset(edge: .bottom, spacing: 0) {
                            WerkBottomBar(error: problems.isEmpty ? error : nil, hint: problems.first) {
                                Button { Task { await post() } } label: {
                                    if isPosting { ProgressView() } else { Text("Post job") }
                                }
                                .buttonStyle(.werkPrimary)
                                .disabled(isPosting || !problems.isEmpty)
                                .accessibilityLabel("Post job")
                            }
                        }
                } else {
                    ProgressView()
                }
            }
            .navigationTitle("Post a job")
            .navigationBarTitleDisplayMode(.inline)
            .sensoryFeedback(.success, trigger: posted)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .onAppear(perform: ensureDraft)
        }
    }

    private func ensureDraft() {
        guard drafts.isEmpty else { return }
        // Default start: tomorrow at 08:00.
        let calendar = Calendar.current
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: .now) ?? .now
        let start = calendar.date(bySettingHour: 8, minute: 0, second: 0, of: tomorrow) ?? tomorrow
        context.insert(JobDraft(startsAt: start))
        try? context.save()
    }

    private func post() async {
        // Posting carries no idempotency key, so a second tap must not send twice.
        guard !isPosting, let draft = drafts.first, let request = PostJobRules.request(from: draft) else { return }
        isPosting = true
        defer { isPosting = false }
        do {
            _ = try await app.postJob(request)
            context.delete(draft)
            try? context.save()
            posted += 1
            dismiss()
            onPosted()
        } catch {
            self.error = PostJobRules.message(for: error)
        }
    }
}

private struct PostJobForm: View {
    @Bindable var draft: JobDraft
    let problems: [String]

    var body: some View {
        Form {
            Section("What") {
                field("Title, e.g. Weekend waiter", text: $draft.title)
                VStack(alignment: .leading, spacing: 10) {
                    caption("Kind of work")
                    CategoryPills(selection: $draft.category)
                }
                .padding(.vertical, 4)
                field("What the worker will do (optional)", text: $draft.jobDescription, axis: .vertical)
                    .lineLimit(2...6)
            }
            Section {
                field("Area, e.g. Adum", text: $draft.area)
                    .textContentType(.addressCity)
                field("Landmark, e.g. behind the post office", text: $draft.landmark)
            } header: {
                Text("Where")
            } footer: {
                Text("Workers see the area. The landmark helps them find you.").foregroundStyle(Color.werkMuted)
            }
            Section("When") {
                DatePicker("Starts", selection: $draft.startsAt, in: Date.now..., displayedComponents: [.date, .hourAndMinute])
                Picker("How long", selection: $draft.durationMinutes) {
                    ForEach([60, 120, 180, 240, 360, 480, 600], id: \.self) { Text($0.asDuration).tag($0) }
                }
            }
            Section("Pay") {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("GHS").accessibilityHidden(true)
                    field("e.g. 80", text: $draft.payText)
                        .keyboardType(.decimalPad)
                        .accessibilityLabel("Pay in Ghana cedis")
                }
                .font(.title.bold())
                .foregroundStyle(Color.werkInk)
                .padding(.vertical, 4)
                VStack(alignment: .leading, spacing: 10) {
                    caption("Paid per")
                    SegmentPills(options: PayUnit.allCases.map { (value: $0.rawValue, title: $0.rawValue.capitalized) },
                                 selection: $draft.payUnitRaw)
                }
                .padding(.vertical, 4)
                if let pesewas = Money.pesewas(from: draft.payText), pesewas > 0 {
                    DetailRow(label: "Workers see") {
                        PayText(pesewas: pesewas, unit: PayUnit(rawValue: draft.payUnitRaw))
                    }
                }
            }
            Section("Workers") {
                Stepper("Workers needed: \(draft.slots)", value: $draft.slots, in: 1...50)
                Toggle("Only verified workers", isOn: $draft.requiresVerifiedWorker)
                field("What they need to bring or know (optional)", text: $draft.requirements, axis: .vertical)
                    .lineLimit(2...4)
            }
            Section("Review") {
                if problems.isEmpty {
                    StatusLabel(text: "Ready to post. Your draft is saved on this phone.", systemImage: "checkmark.circle", tone: .ok)
                } else {
                    ForEach(problems, id: \.self) { StatusLabel(text: $0, systemImage: "circle") }
                }
            }
        }
        .werkForm()
        .onChange(of: contents) { try? draft.modelContext?.save() }
    }

    /// Every field of the draft, so a change to any of them is saved.
    private var contents: [AnyHashable] {
        [draft.title, draft.category, draft.jobDescription, draft.area, draft.landmark, draft.startsAt,
         draft.durationMinutes, draft.payText, draft.payUnitRaw, draft.slots, draft.requiresVerifiedWorker, draft.requirements]
    }

    private func caption(_ text: String) -> some View {
        Text(text).font(.caption).foregroundStyle(Color.werkMuted)
    }

    /// The system's placeholder grey is too faint for text that is the field's only label.
    private func field(_ prompt: String, text: Binding<String>, axis: Axis = .horizontal) -> some View {
        TextField(prompt, text: text, prompt: Text(prompt).foregroundStyle(Color.werkMuted), axis: axis)
    }
}

/// One tap per kind of work, with the chosen one in ink.
private struct CategoryPills: View {
    @Binding var selection: String

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(JobCategory.allCases) { category in
                        ChoicePill(title: category.label, icon: category.icon, isSelected: category.rawValue == selection) {
                            selection = category.rawValue
                        }
                    }
                }
            }
            .scrollIndicators(.hidden)
            // Scrolls to the row's edges, but starts in line with its text.
            .contentMargins(.horizontal, WerkMetrics.gutter, for: .scrollContent)
            .padding(.horizontal, -WerkMetrics.gutter)
            // A saved draft may have a pill chosen that is off to the right.
            .onAppear { proxy.scrollTo(selection, anchor: .center) }
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}
