import SwiftUI

/// The one ink card: pay the user recorded so far, and the two things they do
/// most. A total of agreed pay, never a balance: WERK doesn't hold money.
struct HomeHeroCard: View {
    struct Action: Identifiable {
        let title: String
        let icon: String
        let run: () -> Void
        var id: String { title }
    }

    let caption: String
    let total: PayTotals.Total
    /// Ends "Agreed pay from 3 jobs …".
    let recordedHow: String
    let emptyNote: String
    let actions: [Action]
    /// The small pill in the top corner.
    var corner: (title: String, spoken: String, run: () -> Void)?

    /// Kept between launches: people open WERK where others can see the screen.
    @AppStorage("werk.hidesEarnings") private var hidesAmount = false
    @Environment(\.dynamicTypeSize) private var typeSize

    private var note: String {
        let left = switch total.unknown {
        case 0: ""
        case 1: "1 hourly job has no planned length, so it isn't counted"
        default: "\(total.unknown) hourly jobs have no planned length, so they aren't counted"
        }
        guard total.jobs > 0 else { return left.isEmpty ? emptyNote : left }
        let sum = "Agreed pay from \(total.jobs) \(total.jobs == 1 ? "job" : "jobs") \(recordedHow)"
        return left.isEmpty ? sum : "\(sum). \(left)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            captionRow
            amountRow
            Text(note)
                .font(.footnote)
                .foregroundStyle(Color.werkMutedOnInk)
                .fixedSize(horizontal: false, vertical: true)
            actionPills.padding(.top, 20)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            Color.werkInk
                .overlay(alignment: .topTrailing) {
                    // The logo's ribbon, faint enough for the words over it.
                    WerkRibbon()
                        .fill(LinearGradient(colors: [.werkCopper.opacity(0.6), .werkCopper.opacity(0.2)], startPoint: .top, endPoint: .bottom))
                        .frame(width: 124, height: 106)
                        .offset(x: 26)
                }
                .clipShape(.rect(cornerRadius: WerkMetrics.cardRadius))
                .accessibilityHidden(true)
        }
    }

    private var captionRow: some View {
        HStack(spacing: 12) {
            Text(caption).font(.subheadline).foregroundStyle(Color.werkOnInk)
                .frame(maxWidth: .infinity, alignment: .leading)
                // Spoken with the amount, which VoiceOver reaches after the corner button.
                .accessibilityHidden(true)
            if let corner, !typeSize.isAccessibilitySize {
                Button(corner.title, action: corner.run)
                    .buttonStyle(.werkPill)
                    .accessibilityLabel(corner.spoken)
            }
        }
    }

    private var amountRow: some View {
        HStack(spacing: 4) {
            Text(hidesAmount ? "GHS ••••" : Money.ghs(total.pesewas))
                .font(.title.weight(.bold))
                .monospacedDigit()
                .lineLimit(2)
                .minimumScaleFactor(0.6)
                .foregroundStyle(Color.werkOnInk)
                .accessibilityLabel("\(caption), \(hidesAmount ? "amount hidden" : Money.spoken(total.pesewas))")
            Button { hidesAmount.toggle() } label: {
                Image(systemName: hidesAmount ? "eye.slash" : "eye")
                    .font(.body)
                    .foregroundStyle(Color.werkOnInk)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.werkCard)
            .accessibilityLabel(hidesAmount ? "Show amount" : "Hide amount")
        }
    }

    private var actionPills: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 10)) : AnyLayout(HStackLayout(spacing: 12))
        return layout {
            ForEach(actions) { action in
                Button(action: action.run) {
                    Label(action.title, systemImage: action.icon)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .buttonStyle(.werkPillWide)
            }
            // At these sizes the corner has no room beside the caption.
            if let corner, typeSize.isAccessibilitySize {
                Button(corner.title, action: corner.run)
                    .buttonStyle(.werkPillWide)
                    .accessibilityLabel(corner.spoken)
            }
        }
    }
}

#Preview {
    HomeHeroCard(caption: "Earned so far", total: .init(pesewas: 120_075, jobs: 3),
                 recordedHow: "you confirmed as paid", emptyNote: "Jobs you confirm as paid add up here",
                 actions: [.init(title: "Find work", icon: "magnifyingglass") {}, .init(title: "My work", icon: "checklist") {}],
                 corner: ("History", "History", {}))
        .padding()
}
