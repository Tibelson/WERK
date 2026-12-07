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
                    TextField("Any area, e.g. Adum", text: $draft.area)
                        .textContentType(.addressCity)
                }
                Section {
                    HStack {
                        Text("GHS")
                        TextField("Any", text: $payText)
                            .keyboardType(.numberPad)
                            .onChange(of: payText) { _, text in
                                let digits = text.filter(\.isNumber)
                                if digits != text { payText = digits }
                                draft.minPayCedis = Int(digits)
                            }
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Minimum pay in Ghana cedis")
                } header: {
                    Text("Minimum pay")
                }
                if draft.isActive {
                    Section {
                        Button("Clear Filters", role: .destructive) {
                            draft = JobsFilter()
                            payText = ""
                        }
                    }
                }
            }
            .werkBackground()
            .navigationTitle("Filter")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Apply") {
                        filter = draft
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
