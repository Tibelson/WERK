import SwiftUI

/// Accepted ●━━━━●━━━───○ Paid. Ink up to where the job is, half a segment
/// towards the next stop, grey for the rest. Vertical at accessibility sizes,
/// where three labels no longer fit side by side.
struct StepTracker: View {
    let steps: [TrackStep]
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isDrawn = false

    private let node: CGFloat = 24

    var body: some View {
        Group {
            if typeSize.isAccessibilitySize { vertical } else { horizontal }
        }
        .onAppear {
            guard !isDrawn else { return }
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.5).delay(0.1)) { isDrawn = true }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Progress")
        .accessibilityValue(spoken)
    }

    private var horizontal: some View {
        VStack(spacing: 8) {
            HStack(spacing: 0) {
                ForEach(Array(steps.enumerated()), id: \.element.id) { index, step in
                    dot(step.state)
                    if index < steps.count - 1 { bar(from: step.state, to: steps[index + 1].state) }
                }
            }
            HStack(alignment: .top, spacing: 8) {
                ForEach(Array(steps.enumerated()), id: \.element.id) { index, step in
                    let edge: HorizontalAlignment = index == 0 ? .leading : index == steps.count - 1 ? .trailing : .center
                    caption(step, alignment: edge)
                        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: edge, vertical: .top))
                }
            }
        }
    }

    private var vertical: some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(steps) { step in
                HStack(alignment: .top, spacing: 12) {
                    dot(step.state)
                    caption(step, alignment: .leading)
                }
            }
        }
    }

    private func caption(_ step: TrackStep, alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 2) {
            Text(step.title)
                .font(.footnote.weight(step.state == .done ? .semibold : .regular))
                .foregroundStyle(step.state == .done ? Color.werkInk : Color.werkMuted)
            if let detail = line(under: step) {
                Text(detail).font(.caption2).foregroundStyle(Color.werkMuted)
            }
        }
        .multilineTextAlignment(alignment == .trailing ? .trailing : alignment == .center ? .center : .leading)
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private func dot(_ state: TrackStep.State) -> some View {
        switch state {
        case .done:
            Circle().fill(Color.werkInk)
                .overlay { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.werkOnInk) }
                .frame(width: node, height: node)
        case .current:
            Circle().fill(Color.werkPage)
                .overlay { Circle().strokeBorder(Color.werkInk, lineWidth: 2.5) }
                .overlay { Circle().fill(Color.werkInk).frame(width: 8, height: 8) }
                .frame(width: node, height: node)
        case .todo:
            Circle().fill(Color.werkTrack).frame(width: node, height: node)
        }
    }

    private func bar(from: TrackStep.State, to: TrackStep.State) -> some View {
        Rectangle().fill(Color.werkTrack)
            .overlay(alignment: .leading) {
                Rectangle().fill(Color.werkInk)
                    .scaleEffect(x: isDrawn ? JobProgress.fill(from: from, to: to) : 0, anchor: .leading)
            }
            .frame(height: 3)
            .frame(maxWidth: .infinity)
    }

    private func line(under step: TrackStep) -> String? {
        step.detail ?? step.at.map { "\($0.shortDay), \($0.jobHour)" }
    }

    private var spoken: String {
        steps.map { step in
            let state = switch step.state {
            case .done: "done"
            case .current: "next"
            case .todo: "not yet"
            }
            return [step.title, state, line(under: step)].compactMap { $0 }.joined(separator: ", ")
        }.joined(separator: ". ")
    }
}

#Preview {
    StepTracker(steps: [
        TrackStep(title: "Accepted", at: .now, state: .done),
        TrackStep(title: "Work done", detail: "You confirmed", state: .current),
        TrackStep(title: "Paid", state: .todo),
    ])
    .padding()
}
