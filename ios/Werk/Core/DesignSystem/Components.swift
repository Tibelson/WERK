import SwiftUI
import UIKit

/// "Offline · updated 10:42" at the top of a list (ios-screen skill).
struct OfflineBanner: View {
    let text: String

    var body: some View {
        Label(text, systemImage: "wifi.slash")
            .font(.footnote)
            .foregroundStyle(.secondary)
            .accessibilityLabel(text)
    }
}

/// Pay in the shared format, read aloud as "80 Ghana cedis per shift".
struct PayText: View {
    let pesewas: Int
    let unit: PayUnit?

    var body: some View {
        Text(Money.ghs(pesewas, per: unit))
            .monospacedDigit()
            .accessibilityLabel(Money.spoken(pesewas, per: unit))
    }
}

/// Never colour alone: icon + text (accessibility-check skill).
struct VerifiedBadge: View {
    var body: some View {
        Label("Verified", systemImage: "checkmark.seal.fill")
            .font(.caption)
            .foregroundStyle(.tint)
            .accessibilityLabel("Verified poster")
    }
}

/// A status with an icon and words, e.g. "Waiting to send".
struct StatusLabel: View {
    let text: String
    let systemImage: String
    var tint: Color = .secondary

    var body: some View {
        Label(text, systemImage: systemImage)
            .font(.subheadline)
            .foregroundStyle(tint)
    }
}

/// The job's short code with a Copy button (`tel:` links can't carry `*`/`#`).
struct ShortCodeRow: View {
    let code: String
    @State private var copied = 0

    var body: some View {
        LabeledContent("Job code") {
            HStack {
                Text(code).font(.body.monospaced())
                Button {
                    UIPasteboard.general.string = code
                    copied += 1
                } label: {
                    Image(systemName: "doc.on.doc")
                        .frame(minWidth: 44, minHeight: 44)
                }
                .buttonStyle(.borderless)
                .accessibilityLabel("Copy job code \(code)")
            }
        }
        .sensoryFeedback(.success, trigger: copied)
    }
}

extension Date {
    /// "Sat 12 Dec, 08:00"
    var jobTime: String {
        formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute())
    }
}

extension JobApplication {
    /// What the worker sees for this application: always icon + words.
    var displayStatus: (text: String, icon: String, tint: Color) {
        switch syncState {
        case .pending: return ("Waiting to send", "clock.arrow.circlepath", .werkPending)
        case .failed: return ("Not sent: \(SyncCopy.reason(failureReason))", "exclamationmark.triangle.fill", .red)
        case .synced:
            switch status {
            case "accepted": return ("Accepted", "checkmark.circle.fill", .green)
            case "rejected": return ("Not selected", "xmark.circle", .secondary)
            case "withdrawn": return ("Withdrawn", "arrow.uturn.backward.circle", .secondary)
            default: return ("Applied · waiting for the poster", "paperplane", .werkCopper)
            }
        }
    }
}
