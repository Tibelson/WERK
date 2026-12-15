import SwiftData
import SwiftUI

/// Post a Job: Form sections What · Where · When & Pay · Workers. The form
/// edits a `JobDraft` row, saved on every change; posting needs a connection
/// (the contract has no offline op for it), and the draft waits until then.
struct PostJobView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query private var drafts: [JobDraft]
    @State private var isPosting = false
    @State private var error: String?
    @State private var posted = 0

    var body: some View {
        NavigationStack {
            Group {
                if let draft = drafts.first {
                    PostJobForm(draft: draft, error: error)
                } else {
                    ProgressView()
                }
            }
            .werkBackground()
            .navigationTitle("Post a Job")
            .navigationBarTitleDisplayMode(.inline)
            .sensoryFeedback(.success, trigger: posted)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if isPosting {
                        ProgressView()
                    } else {
                        Button("Post") { Task { await post() } }
                            .disabled(drafts.first.map { !PostJobRules.problems($0).isEmpty } ?? true)
                    }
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
        guard let draft = drafts.first, let request = PostJobRules.request(from: draft) else { return }
        isPosting = true
        defer { isPosting = false }
        do {
            _ = try await app.postJob(request)
            context.delete(draft)
            try? context.save()
            posted += 1
            dismiss()
        } catch {
            self.error = PostJobRules.message(for: error)
        }
    }
}

private struct PostJobForm: View {
    @Bindable var draft: JobDraft
    let error: String?

    var body: some View {
        let problems = PostJobRules.problems(draft)
        Form {
            Section("What") {
                TextField("Title, e.g. Weekend waiter", text: $draft.title)
                Picker("Category", selection: $draft.category) {
                    ForEach(JobCategory.allCases) { Text($0.label).tag($0.rawValue) }
                }
                TextField("What the worker will do (optional)", text: $draft.jobDescription, axis: .vertical)
                    .lineLimit(2...6)
            }
            Section {
                TextField("Area, e.g. Adum", text: $draft.area)
                    .textContentType(.addressCity)
                TextField("Landmark, e.g. behind the post office", text: $draft.landmark)
            } header: {
                Text("Where")
            } footer: {
                Text("Workers see the area. The landmark helps them find you.")
            }
            Section("When & Pay") {
                DatePicker("Starts", selection: $draft.startsAt, in: Date.now..., displayedComponents: [.date, .hourAndMinute])
                Picker("How long", selection: $draft.durationMinutes) {
                    ForEach([60, 120, 180, 240, 360, 480, 600], id: \.self) { minutes in
                        Text(Duration.seconds(minutes * 60).formatted(.units(allowed: [.hours], width: .wide))).tag(minutes)
                    }
                }
                HStack {
                    Text("GHS")
                    TextField("Pay, e.g. 80", text: $draft.payText)
                        .keyboardType(.decimalPad)
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Pay in Ghana cedis")
                Picker("Paid per", selection: $draft.payUnitRaw) {
                    ForEach(PayUnit.allCases, id: \.self) { Text($0.rawValue.capitalized).tag($0.rawValue) }
                }
                .pickerStyle(.segmented)
                if let pesewas = Money.pesewas(from: draft.payText), pesewas > 0 {
                    LabeledContent("Workers see") {
                        PayText(pesewas: pesewas, unit: PayUnit(rawValue: draft.payUnitRaw))
                    }
                }
            }
            Section("Workers") {
                Stepper("Workers needed: \(draft.slots)", value: $draft.slots, in: 1...50)
                Toggle("Only verified workers", isOn: $draft.requiresVerifiedWorker)
                TextField("What they need to bring or know (optional)", text: $draft.requirements, axis: .vertical)
                    .lineLimit(2...4)
            }
            Section {
                if let error {
                    Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.werkDanger)
                }
                if problems.isEmpty {
                    Label("Ready to post. Your draft is saved on this phone.", systemImage: "checkmark.circle")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(problems, id: \.self) { Label($0, systemImage: "circle").foregroundStyle(.secondary) }
                }
            } header: {
                Text("Review")
            }
        }
        .onChange(of: draft.title) { save() }
        .onChange(of: draft.payText) { save() }
        .onChange(of: draft.area) { save() }
        .onChange(of: draft.startsAt) { save() }
        .onChange(of: draft.slots) { save() }
    }

    private func save() { try? draft.modelContext?.save() }
}
