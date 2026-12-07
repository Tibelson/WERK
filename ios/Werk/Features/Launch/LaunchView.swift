import SwiftUI

/// The cold-launch brand moment, built from the lockup on `docs/themes.png`:
/// `[W]  |  WERK / WORK • EARN • GROW`.
///
/// 1. The W mark is already there: the system launch screen shows it at the
///    same size and place (LaunchMark, 92 pt, screen centre), so there's no gap.
/// 2. A thin vertical bar grows beside it.
/// 3. WERK slides out from behind the bar; the text column widens as it does,
///    so the whole lockup stays centred and the mark eases left.
/// 4. The tagline slides out from the bar beneath it. Short hold.
/// 5. It collapses along the same path in reverse, then hands over to the app.
///
/// Critically damped springs (no bounce: nothing was thrown). A tap skips it at
/// any point. Reduce Motion gets the finished lockup and a cross-fade instead.
struct LaunchView: View {
    var onFinish: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var markIn = true
    @State private var barIn = false
    @State private var wordIn = false
    @State private var tagIn = false
    @State private var textWidth: CGFloat = 0
    @State private var finished = false

    private let barHeight: CGFloat = 64
    private let gap: CGFloat = 18

    var body: some View {
        ZStack {
            Color.werkInk.ignoresSafeArea()

            HStack(spacing: 0) {
                Image("BrandMark")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 92)
                    .scaleEffect(markIn ? 1 : 0.6)
                    .opacity(markIn ? 1 : 0)

                // The bar takes no room until it appears, so the mark starts dead centre.
                Capsule()
                    .fill(Color.werkPaper.opacity(0.5))
                    .frame(width: 2, height: barIn ? barHeight : 0)
                    .padding(.horizontal, barIn ? gap : 0)
                    .opacity(barIn ? 1 : 0)

                // The text emerges from the bar: the column's leading edge is the
                // bar, it clips, and the text slides in from fully behind it.
                VStack(alignment: .leading, spacing: 8) {
                    WerkWordmark()
                        .offset(x: wordIn ? 0 : -textWidth)
                    WerkTagline()
                        .offset(x: tagIn ? 0 : -textWidth)
                        .opacity(tagIn ? 1 : 0)
                }
                .fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { textWidth = $0 }
                .frame(width: wordIn ? textWidth : 0, alignment: .leading)
                .clipped()
            }
            // A brand moment, not reading material: cap the size so it never overflows.
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
        // Centre on the whole screen, as the launch screen does, so the mark doesn't jump.
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture { finish() }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("WERK. Work, earn, grow.")
        .accessibilityHint("Double-tap to skip.")
        .accessibilityAddTraits(.isButton)
        .task { await play() }
    }

    private func play() async {
        if reduceMotion {
            var noAnimation = Transaction()
            noAnimation.disablesAnimations = true
            withTransaction(noAnimation) { markIn = true; barIn = true; wordIn = true; tagIn = true }
            guard await pause(0.9) else { return }
            finish()
            return
        }

        // Reveal (the mark is already on screen, handed over from the launch screen)
        guard await pause(0.15) else { return }
        withAnimation(.spring(duration: 0.35, bounce: 0)) { barIn = true }
        guard await pause(0.2) else { return }
        withAnimation(.spring(duration: 0.55, bounce: 0)) { wordIn = true }
        guard await pause(0.3) else { return }
        withAnimation(.spring(duration: 0.5, bounce: 0)) { tagIn = true }
        guard await pause(0.75) else { return }

        // Collapse — the same path, in reverse order
        withAnimation(.spring(duration: 0.35, bounce: 0)) { tagIn = false }
        guard await pause(0.12) else { return }
        withAnimation(.spring(duration: 0.4, bounce: 0)) { wordIn = false }
        guard await pause(0.28) else { return }
        withAnimation(.spring(duration: 0.3, bounce: 0)) { barIn = false }
        guard await pause(0.12) else { return }
        withAnimation(.spring(duration: 0.35, bounce: 0)) { markIn = false }
        guard await pause(0.2) else { return }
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
        .preferredColorScheme(.dark)
}
