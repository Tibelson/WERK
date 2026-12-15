import SwiftUI

/// 1–5 stars and an optional comment, sent through the `RATE` sync op, so it
/// works offline like every other agreement action.
struct RatingSheet: View {
    let agreement: Agreement
    let ratingWorker: Bool
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var stars = 0
    @State private var comment = ""
    @State private var saveError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    StarPicker(stars: $stars)
                        .frame(maxWidth: .infinity)
                        .listRowBackground(Color.clear)
                } header: {
                    Text(ratingWorker ? "How was the worker?" : "How was the poster?")
                } footer: {
                    Text(agreement.jobTitle)
                }
                Section {
                    TextField("Optional", text: $comment, axis: .vertical)
                        .lineLimit(3...6)
                } header: {
                    Text("Comment")
                } footer: {
                    Text("\(comment.count) of 500 characters")
                        .foregroundStyle(comment.count > 500 ? .red : .secondary)
                }
                if let saveError {
                    Section { Text(saveError).foregroundStyle(Color.werkDanger) }
                }
            }
            .werkBackground()
            .navigationTitle("Rate")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send") {
                        do {
                            try app.outbox.rate(agreement, stars: stars, comment: comment)
                            Task { await app.sync() }
                            dismiss()
                        } catch {
                            saveError = "Couldn't save your rating on this phone. Try again."
                        }
                    }
                    .disabled(stars == 0 || comment.count > 500)
                }
            }
        }
    }
}

/// Five tappable stars, 44 pt each, adjustable with VoiceOver swipes.
struct StarPicker: View {
    @Binding var stars: Int

    var body: some View {
        HStack(spacing: 4) {
            ForEach(1...5, id: \.self) { value in
                Button {
                    stars = value
                } label: {
                    Image(systemName: value <= stars ? "star.fill" : "star")
                        .font(.title)
                        .foregroundStyle(value <= stars ? Color.werkCopper : .secondary)
                        .frame(minWidth: 44, minHeight: 44)
                }
                .buttonStyle(.borderless)
            }
        }
        .sensoryFeedback(.selection, trigger: stars)
        .accessibilityElement()
        .accessibilityLabel("Rating")
        .accessibilityValue(stars == 0 ? "None" : "\(stars) of 5 stars")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: stars = min(5, stars + 1)
            case .decrement: stars = max(1, stars - 1)
            @unknown default: break
            }
        }
    }
}
