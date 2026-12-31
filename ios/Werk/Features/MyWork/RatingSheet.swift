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

    private static let words = ["Poor", "Fair", "Okay", "Good", "Great"]
    private static let commentLimit = 500

    var body: some View {
        NavigationStack {
            WerkPage(spacing: 24) {
                question
                commentField
            }
            .navigationTitle("Rate")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                WerkBottomBar(error: saveError) {
                    Button("Send rating", action: send)
                        .buttonStyle(.werkPrimary)
                        .disabled(stars == 0 || comment.count > Self.commentLimit)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var question: some View {
        VStack(spacing: 16) {
            VStack(spacing: 4) {
                Text(ratingWorker ? "How was the worker?" : "How was the poster?")
                    .font(.title2.bold())
                    .foregroundStyle(Color.werkInk)
                    .accessibilityAddTraits(.isHeader)
                Text(agreement.jobTitle).font(.subheadline).foregroundStyle(Color.werkMuted)
            }
            .fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 8) {
                StarPicker(stars: $stars)
                // Always there, so the first tap doesn't push the page down.
                Text(stars == 0 ? "Tap a star" : Self.words[stars - 1])
                    .font(.headline)
                    .foregroundStyle(stars == 0 ? Color.werkMuted : Color.werkInk)
                    .accessibilityHidden(stars == 0)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }

    private var commentField: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Comment")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color.werkInk)
                .accessibilityHidden(true)
            TextField("Comment", text: $comment, prompt: Text("Optional").foregroundStyle(Color.werkMuted), axis: .vertical)
                .foregroundStyle(Color.werkInk)
                .lineLimit(3...6)
                .werkCard()
            Text("\(comment.count) of \(Self.commentLimit) characters")
                .font(.footnote)
                .foregroundStyle(comment.count > Self.commentLimit ? Color.werkDanger : Color.werkMuted)
        }
    }

    private func send() {
        do {
            try app.outbox.rate(agreement, stars: stars, comment: comment)
            Task { await app.sync() }
            dismiss()
        } catch {
            saveError = "Couldn't save your rating on this phone. Try again."
        }
    }
}

/// Five tappable stars, at least 44 pt each, adjustable with VoiceOver swipes.
struct StarPicker: View {
    @Binding var stars: Int

    var body: some View {
        HStack(spacing: 4) {
            ForEach(1...5, id: \.self) { value in
                Button {
                    stars = value
                } label: {
                    // Copper alone is too faint on white, so the ink outline stays.
                    Image(systemName: "star")
                        .foregroundStyle(Color.werkInk)
                        .background {
                            if value <= stars { Image(systemName: "star.fill").foregroundStyle(Color.werkCopper) }
                        }
                        .font(.largeTitle)
                        .frame(minWidth: 44, minHeight: 52)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        // Any larger and five no longer fit across a small phone.
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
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
