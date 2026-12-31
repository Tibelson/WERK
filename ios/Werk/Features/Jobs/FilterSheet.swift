import SwiftUI

/// Filter jobs by category, area and minimum pay (apple.md §4: a sheet with a Form).
struct FilterSheet: View {
    @Binding var filter: JobsFilter
    @Environment(\.dismiss) private var dismiss
    @State private var draft: JobsFilter
    @State private var payText: String

    init(filter: Binding<JobsFilter>) {
        _filter = filter
        _draft = State(initialValue: filter.wrappedValue)
        _payText = State(initialValue: filter.wrappedValue.minPayCedis.map(String.init) ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Kind of work") {
                    Picker("Category", selection: $draft.category) {
                        Text("Any").tag(JobCategory?.none)
                        ForEach(JobCategory.allCases) { Text($0.label).tag(JobCategory?.some($0)) }
                    }
                }
                Section("Area") {
                    TextField("Any area, e.g. Adum", text: $draft.area,
                              prompt: Text("Any area, e.g. Adum").foregroundStyle(Color.werkMuted))
                        .textContentType(.addressCity)
                }
                Section {
                    HStack {
                        Text("GHS").accessibilityHidden(true)
                        TextField("Any", text: $payText, prompt: Text("Any").foregroundStyle(Color.werkMuted))
                            .keyboardType(.numberPad)
                            .onChange(of: payText) { _, text in
                                let digits = text.filter(\.isNumber)
                                if digits != text { payText = digits }
                                draft.minPayCedis = Int(digits)
                            }
                            .accessibilityLabel("Minimum pay in Ghana cedis")
                    }
                } header: {
                    Text("Minimum pay")
                }
            }
            .werkForm()
            .navigationTitle("Filter")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                if draft.isActive {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Reset") {
                            draft = JobsFilter()
                            payText = ""
                        }
                    }
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                WerkBottomBar {
                    Button("Show jobs") {
                        filter = draft
                        dismiss()
                    }
                    .buttonStyle(.werkPrimary)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
