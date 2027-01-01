import SwiftUI

/// The cold-launch brand moment, in the app's own look: a white page, the ink W
/// tile, and the step tracker counting WORK, EARN, GROW in copper.
///
/// 1. The tile is already there: the system launch screen shows the same image
///    at the same place (LaunchMark, screen centre), so there's no gap.
/// 2. WERK and the three steps open beneath it, and the tile eases up.
/// 3. The steps fill one after another, then it fades into the app.
///
/// Critically damped springs (no bounce: nothing was thrown). A tap skips it at
/// any point. Reduce Motion gets the finished lockup and a cross-fade instead.
struct LaunchView: View {
    var onFinish: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var isOpen = false
    @State private var stepsDone = 0
    @State private var wordsHeight: CGFloat = 0
    @State private var finished = false

    private let steps = ["WORK", "EARN", "GROW"]

    var body: some View {
        ZStack {
            Color.werkPage.ignoresSafeArea()

            VStack(spacing: 0) {
                Image("LaunchMark")
                // No height until it opens, so the tile starts dead centre.
                words
                    .fixedSize(horizontal: false, vertical: true)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { wordsHeight = $0 }
                    .frame(height: isOpen ? wordsHeight : 0, alignment: .top)
                    .opacity(isOpen ? 1 : 0)
            }
            // A brand moment, not reading material: cap the size so it never overflows.
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
        // Centre on the whole screen, as the launch screen does, so the tile doesn't jump.
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture { finish() }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("WERK. Work, earn, grow.")
        .accessibilityHint("Double-tap to skip.")
        .accessibilityAddTraits(.isButton)
        .task { await play() }
    }

    private var words: some View {
        VStack(spacing: 22) {
            WerkWordmark(letters: .werkInk)
            HStack(spacing: 8) {
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    let isDone = index < stepsDone
                    VStack(spacing: 9) {
                        Capsule().fill(Color.werkLine)
                            .overlay(alignment: .leading) {
                                Rectangle().fill(Color.werkCopper).scaleEffect(x: isDone ? 1 : 0, anchor: .leading)
                            }
                            .clipShape(Capsule())
                            .frame(height: 4)
                        Text(step)
                            .font(.caption.weight(.semibold))
                            .tracking(3)
                            .foregroundStyle(isDone ? Color.werkInk : Color.werkMuted)
                    }
                }
            }
            .frame(width: 236)
        }
        .padding(.top, 24)
    }

    private func play() async {
        if reduceMotion {
            isOpen = true
            stepsDone = steps.count
            guard await pause(0.9) else { return }
            finish()
            return
        }

        guard await pause(0.15) else { return }
        withAnimation(.spring(duration: 0.5, bounce: 0)) { isOpen = true }
        guard await pause(0.3) else { return }
        for count in 1...steps.count {
            withAnimation(.easeOut(duration: 0.3)) { stepsDone = count }
            guard await pause(0.25) else { return }
        }
        guard await pause(0.35) else { return }
        finish()
    }

    /// Sleeps; false if the view went away or the user skipped.
    private func pause(_ seconds: Double) async -> Bool {
        do { try await Task.sleep(for: .seconds(seconds)) } catch { return false }
        return !finished
    }

    private func finish() {
        guard !finished else { return }
        finished = true
        onFinish()
    }
}

#Preview {
    LaunchView {}
}
