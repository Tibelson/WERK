import SwiftUI
import UIKit

// MARK: Status

/// "In transit"-style chip: soft fill, icon and words.
struct StatusChip: View {
    let text: String
    let icon: String
    var tone: StatusTone = .neutral

    init(_ status: JobStatus) {
        self.init(text: status.text, icon: status.icon, tone: status.tone)
    }

    init(text: String, icon: String, tone: StatusTone = .neutral) {
        self.text = text
        self.icon = icon
        self.tone = tone
    }

    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: icon).imageScale(.small).accessibilityHidden(true)
            Text(text)
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(tone.text)
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(tone.fill, in: Capsule())
        .accessibilityElement(children: .combine)
    }
}

/// A status on its own line: icon and words, wrapping freely (long reasons).
struct StatusLabel: View {
    let text: String
    let systemImage: String
    var tone: StatusTone = .neutral

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: systemImage).accessibilityHidden(true)
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
        .font(.subheadline)
        .foregroundStyle(tone == .neutral ? Color.werkMuted : tone.text)
        .accessibilityElement(children: .combine)
    }
}

/// "Offline · updated 10:42" at the top of a page (ios-screen skill).
struct OfflineBanner: View {
    let text: String

    var body: some View {
        StatusLabel(text: text, systemImage: "wifi.slash", tone: .pending)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(StatusTone.pending.fill, in: .rect(cornerRadius: 14))
    }
}

/// Never colour alone: icon + text (accessibility-check skill).
struct VerifiedBadge: View {
    var body: some View {
        StatusChip(text: "Verified", icon: "checkmark.seal.fill", tone: .info)
            .accessibilityLabel("Verified poster")
    }
}

/// The user's trust level. Icon + words, never colour alone.
struct TierBadge: View {
    let tier: VerificationTier

    var body: some View {
        switch tier {
        case .phone: StatusChip(text: "Phone verified", icon: "phone.fill")
        case .idSubmitted: StatusChip(text: "ID under review", icon: "clock.fill", tone: .pending)
        case .idVerified: StatusChip(text: "ID verified", icon: "checkmark.seal.fill", tone: .ok)
        }
    }
}

/// Read-only stars, read aloud as "4.5 out of 5 stars".
struct StarsText: View {
    let value: Double

    var body: some View {
        let number = value.formatted(.number.precision(.fractionLength(1)))
        HStack(spacing: 4) {
            Image(systemName: "star.fill").imageScale(.small).foregroundStyle(Color.werkCopper)
            Text(number)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(number) out of 5 stars")
    }
}

// MARK: Money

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

/// The amount in bold with its unit beneath, for the right edge of a card.
struct PayStack: View {
    let pesewas: Int
    let unit: PayUnit?
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // Cards stack at these sizes, which puts the pay on the left.
        VStack(alignment: typeSize.isAccessibilitySize ? .leading : .trailing, spacing: 2) {
            Text(Money.ghs(pesewas)).font(.headline).monospacedDigit().foregroundStyle(Color.werkInk)
            if let unit { Text("per \(unit.rawValue)").font(.caption).foregroundStyle(Color.werkMuted) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Money.spoken(pesewas, per: unit))
    }
}

// MARK: Building blocks

/// A pale copper disc with a symbol, e.g. the job's category.
struct CircleIcon: View {
    let systemImage: String
    var size: CGFloat = 46
    var fill: Color = .werkCopperSoft
    var foreground: Color = .werkCopperDeep

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: size * 0.38, weight: .semibold))
            .foregroundStyle(foreground)
            .frame(width: size, height: size)
            .background(fill, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Initials: WERK has no profile photos (data budget, privacy).
struct Avatar: View {
    let name: String?
    var size: CGFloat = 44
    var fill: Color = .werkInk
    var foreground: Color = .werkOnInk

    static func initials(_ name: String?) -> String {
        let words = (name ?? "").split(separator: " ").filter { $0.first?.isLetter == true }
        let letters = [words.first, words.count > 1 ? words.last : nil].compactMap { $0?.first }
        return String(letters).uppercased()
    }

    var body: some View {
        let initials = Self.initials(name)
        Group {
            if initials.isEmpty {
                Image(systemName: "person.fill").font(.system(size: size * 0.42))
            } else {
                Text(initials).font(.system(size: size * 0.36, weight: .bold))
            }
        }
        .foregroundStyle(foreground)
        .frame(width: size, height: size)
        .background(fill, in: Circle())
        .accessibilityHidden(true)
    }
}

/// "Current job" + an optional "See all".
struct SectionHeader: View {
    let title: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(.title3.weight(.semibold)).foregroundStyle(Color.werkInk)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 12)
            if let actionTitle, let action {
                Button(action: action) {
                    Text(actionTitle).font(.subheadline.weight(.medium)).foregroundStyle(Color.werkMuted)
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(actionTitle), \(title)")
            }
        }
        .frame(minHeight: 44)
    }
}

/// A heading with its cards under it.
struct WerkSection<Content: View>: View {
    let title: String
    var onSeeAll: (() -> Void)?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            SectionHeader(title: title, actionTitle: "See all", action: onSeeAll)
            VStack(alignment: .leading, spacing: WerkMetrics.gap) { content }
        }
    }
}

/// Side by side, or stacked at accessibility text sizes.
struct StackingRow<Content: View>: View {
    var alignment: VerticalAlignment = .center
    var spacing: CGFloat = 12
    @ViewBuilder var content: Content
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: spacing))
                                                  : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
    }
}

/// Holds the main step at the bottom, where the thumb reaches it. What went
/// wrong, or what is still missing, is said right above the button.
struct WerkBottomBar<Content: View>: View {
    var error: String?
    var hint: String?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 10) {
            if let error {
                StatusLabel(text: error, systemImage: "exclamationmark.triangle.fill", tone: .danger)
            } else if let hint {
                Text(hint).font(.footnote).foregroundStyle(Color.werkMuted).multilineTextAlignment(.center)
            }
            content
        }
        .padding(.horizontal, WerkMetrics.gutter)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(Color.werkPage)
        .overlay(alignment: .top) { Color.werkLine.frame(height: 1) }
    }
}

/// A choice you tap on or off, in ink when chosen.
struct ChoicePill: View {
    let title: String
    let icon: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon).imageScale(.small).accessibilityHidden(true)
                Text(title)
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(isSelected ? Color.werkOnInk : Color.werkInk)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .background(isSelected ? Color.werkInk : Color.werkCard, in: Capsule())
            .overlay { if !isSelected { Capsule().strokeBorder(Color.werkLine, lineWidth: 1) } }
            .contentShape(Capsule())
        }
        // A custom style also keeps a Form from firing every pill in the row.
        .buttonStyle(.werkCard)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

/// A small caption over a bold value (From / To in the tracker card).
struct LabeledColumn: View {
    let label: String
    let value: String
    var detail: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.caption).foregroundStyle(Color.werkMuted)
            Text(value).font(.subheadline.weight(.semibold)).foregroundStyle(Color.werkInk)
            if let detail { Text(detail).font(.caption).foregroundStyle(Color.werkMuted) }
        }
        .multilineTextAlignment(.leading)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

/// The pay under a job's title on its own page. One text, so the unit wraps
/// with the amount at large sizes.
struct PayHeadline: View {
    let pesewas: Int
    let unit: PayUnit?

    var body: some View {
        (Text(Money.ghs(pesewas)).font(.title3.bold()).monospacedDigit().foregroundStyle(Color.werkInk)
            + Text(unit.map { " / \($0.rawValue)" } ?? "").font(.subheadline).foregroundStyle(Color.werkMuted))
            .accessibilityLabel(Money.spoken(pesewas, per: unit))
    }
}

/// One line of a details card: label on the left, bold value on the right,
/// stacked at accessibility text sizes.
struct DetailRow<Value: View>: View {
    let label: String
    @ViewBuilder var value: Value
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
                                                  : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 16))
        layout {
            Text(label).foregroundStyle(Color.werkMuted)
            if !typeSize.isAccessibilitySize { Spacer(minLength: 0) }
            value
                .fontWeight(.semibold)
                .foregroundStyle(Color.werkInk)
                .multilineTextAlignment(typeSize.isAccessibilitySize ? .leading : .trailing)
        }
        .font(.subheadline)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
    }
}

extension DetailRow where Value == Text {
    init(_ label: String, _ value: String) {
        self.init(label: label) { Text(value) }
    }
}

/// The "Delivery Details" block: a pale blue frame with a quiet heading, and a
/// white card of rows inside it.
struct TintedCard<Content: View>: View {
    let title: String
    let icon: String
    var spacing: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Image(systemName: icon).accessibilityHidden(true)
                Text(title)
            }
            .font(.subheadline.weight(.medium))
            .foregroundStyle(Color.werkMuted)
            .padding(.horizontal, 12)
            .padding(.vertical, 12)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)

            VStack(alignment: .leading, spacing: spacing) { content }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.werkPage, in: .rect(cornerRadius: WerkMetrics.innerRadius))
        }
        .padding(8)
        .background(Color.werkTint, in: .rect(cornerRadius: WerkMetrics.cardRadius))
    }
}

/// Job code in bold with a copy button (`tel:` links can't carry `*`/`#`, so
/// USSD users need the code itself).
struct JobCodeLabel: View {
    let code: String
    @State private var copied = 0
    @State private var showsTick = false

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Job code").font(.caption).foregroundStyle(Color.werkMuted)
                Text(code).font(.headline).foregroundStyle(Color.werkInk)
            }
            .accessibilityElement(children: .combine)
            Button {
                UIPasteboard.general.string = code
                copied += 1
            } label: {
                Image(systemName: showsTick ? "checkmark" : "square.on.square")
                    .font(.subheadline)
                    .foregroundStyle(showsTick ? Color.werkOk : Color.werkMuted)
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Copy job code \(code)")
        }
        .sensoryFeedback(.success, trigger: copied)
        .task(id: copied) {
            guard copied > 0 else { return }
            showsTick = true
            try? await Task.sleep(for: .seconds(1.5))
            showsTick = false
        }
    }
}

/// The person on the other side of an agreement, with the two ways to reach them.
struct ContactCard: View {
    /// Nil when they haven't given one: `fallback` is said instead, and the
    /// avatar shows a person, not initials nobody has.
    let name: String?
    let fallback: String
    let role: String
    /// Nil until the server releases it (after acceptance).
    let phone: String?
    @Environment(\.openURL) private var openURL

    private var dialable: String? {
        phone.map { $0.filter { $0.isNumber || $0 == "+" } }.flatMap { $0.isEmpty ? nil : $0 }
    }

    var body: some View {
        let shown = name ?? fallback
        StackingRow {
            HStack(spacing: 12) {
                Avatar(name: name, size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    Text(shown).font(.headline).foregroundStyle(Color.werkInk)
                    if name != nil { Text(role).font(.subheadline).foregroundStyle(Color.werkMuted) }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            if let dialable {
                HStack(spacing: 12) {
                    action("message.fill", "Text \(shown)", fill: .werkPage, foreground: .werkInk, url: "sms:\(dialable)")
                    action("phone.fill", "Call \(shown)", fill: .werkInk, foreground: .werkOnInk, url: "tel:\(dialable)")
                }
            }
        }
        .padding(10)
        .background(Color.werkTint, in: .rect(cornerRadius: 34))
    }

    private func action(_ icon: String, _ label: String, fill: Color, foreground: Color, url: String) -> some View {
        Button {
            if let url = URL(string: url) { openURL(url) }
        } label: {
            CircleIcon(systemImage: icon, size: 46, fill: fill, foreground: foreground)
        }
        .buttonStyle(.werkCard)
        .accessibilityLabel(label)
    }
}

/// What happened and when, newest last, joined by a dotted line.
struct TimelineCard: View {
    let events: [TimelineEvent]
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(events.enumerated()), id: \.element.id) { index, event in
                row(event, isLast: index == events.count - 1)
            }
        }
        .werkCard()
    }

    private func row(_ event: TimelineEvent, isLast: Bool) -> some View {
        HStack(alignment: .top, spacing: 14) {
            if !typeSize.isAccessibilitySize { time(event).frame(width: 78, alignment: .leading) }
            VStack(spacing: 4) {
                Image(systemName: "checkmark.circle.fill").font(.body).foregroundStyle(Color.werkInk)
                if !isLast {
                    Line().stroke(Color.werkMuted, style: StrokeStyle(lineWidth: 1, dash: [2, 3])).frame(width: 1)
                }
            }
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                if typeSize.isAccessibilitySize { time(event) }
                Text(event.text).font(.subheadline).foregroundStyle(Color.werkInk)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.bottom, isLast ? 0 : 22)
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }

    private func time(_ event: TimelineEvent) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(event.at.formatted(date: .omitted, time: .shortened)).font(.subheadline.weight(.semibold)).foregroundStyle(Color.werkInk)
                .lineLimit(1).minimumScaleFactor(0.8)
            Text(event.at.shortDay).font(.caption).foregroundStyle(Color.werkMuted)
        }
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { $0.move(to: CGPoint(x: rect.midX, y: rect.minY)); $0.addLine(to: CGPoint(x: rect.midX, y: rect.maxY)) }
        }
    }
}

/// An empty section on a page: icon, a line of explanation, maybe one action.
struct EmptyCard: View {
    let icon: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: 10) {
            CircleIcon(systemImage: icon, size: 52)
            Text(title).font(.headline).foregroundStyle(Color.werkInk)
            Text(message).font(.subheadline).foregroundStyle(Color.werkMuted)
                .fixedSize(horizontal: false, vertical: true)
            if let actionTitle, let action {
                Button(actionTitle, action: action).buttonStyle(.werkPrimary).padding(.top, 8)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .werkCard()
    }
}

/// Grey pill with the chosen part in ink (Applied · Upcoming · Completed).
struct SegmentPills<Value: Hashable>: View {
    let options: [(value: Value, title: String)]
    @Binding var selection: Value
    @Namespace private var namespace
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // One under the other at accessibility sizes, where the words would be cut off.
        let stacks = typeSize.isAccessibilitySize
        let layout = stacks ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(spacing: 4))
        let shape = RoundedRectangle(cornerRadius: 26)
        layout {
            ForEach(options, id: \.value) { option in
                let isSelected = option.value == selection
                Button {
                    withAnimation(reduceMotion ? nil : .spring(duration: 0.3, bounce: 0)) { selection = option.value }
                } label: {
                    Text(option.title)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(stacks ? nil : 1)
                        .minimumScaleFactor(stacks ? 1 : 0.7)
                        .foregroundStyle(isSelected ? Color.werkOnInk : Color.werkMuted)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background {
                            if isSelected { Capsule().fill(Color.werkInk).matchedGeometryEffect(id: "pill", in: namespace) }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Color.werkCard, in: shape)
        .overlay { shape.strokeBorder(Color.werkLine, lineWidth: 1) }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

extension FocusState<Bool>.Binding {
    /// Puts the keyboard up on a page that is still arriving. Asking too early
    /// is refused silently (the value falls back to false), so ask again.
    @MainActor
    func takeFocus() async {
        for _ in 0..<8 where !wrappedValue && !Task.isCancelled {
            wrappedValue = true
            try? await Task.sleep(for: .milliseconds(120))
        }
    }
}

/// Search pill with the round ink filter button inside it.
struct WerkSearchField: View {
    let prompt: String
    @Binding var text: String
    var activeFilters = 0
    var isFocused: FocusState<Bool>.Binding
    let onFilter: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").foregroundStyle(Color.werkMuted).accessibilityHidden(true)
            TextField(prompt, text: $text, prompt: Text(prompt).foregroundStyle(Color.werkMuted))
                .foregroundStyle(Color.werkInk)
                .focused(isFocused)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .frame(minHeight: 44)
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Color.werkMuted).frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
            WerkFilterButton(activeFilters: activeFilters, action: onFilter)
        }
        .padding(.leading, 16)
        .padding(4)
        .background(Color.werkPage, in: Capsule())
        .overlay { Capsule().strokeBorder(isFocused.wrappedValue ? Color.werkInk : Color.werkField, lineWidth: 1) }
    }
}

struct WerkFilterButton: View {
    var activeFilters = 0
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            CircleIcon(systemImage: "line.3.horizontal.decrease", size: 44, fill: .werkInk, foreground: .werkOnInk)
                .overlay(alignment: .topTrailing) {
                    if activeFilters > 0 {
                        Text("\(activeFilters)")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(Color.werkInk)
                            .frame(minWidth: 18, minHeight: 18)
                            .background(Color.werkCopper, in: Circle())
                            .overlay { Circle().strokeBorder(Color.werkPage, lineWidth: 2) }
                            .offset(x: 3, y: -3)
                    }
                }
        }
        .buttonStyle(.werkCard)
        .accessibilityLabel(activeFilters > 0 ? "Filter, \(activeFilters) on" : "Filter")
    }
}

/// Shimmer-free placeholder cards while the first sync runs.
struct LoadingCards: View {
    var count = 3

    var body: some View {
        VStack(spacing: WerkMetrics.gap) {
            ForEach(0..<count, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 10) {
                    Text("Loading this job").font(.headline)
                    Text("Area and start time").font(.subheadline)
                }
                .redacted(reason: .placeholder)
                .werkCard()
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading")
    }
}

// MARK: Formatting

extension Date {
    /// "Sat 12 Dec, 08:00"
    var jobTime: String {
        formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute())
    }

    /// "Sat, 12 Dec", or "Today" / "Tomorrow".
    /// Takes the clock the screen was drawn with, so it is redrawn as days pass.
    func jobDay(now: Date) -> String {
        let calendar = Calendar.current
        if calendar.isDate(self, inSameDayAs: now) { return "Today" }
        if let next = calendar.date(byAdding: .day, value: 1, to: now), calendar.isDate(self, inSameDayAs: next) { return "Tomorrow" }
        return formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated))
    }

    /// "12 Dec"
    var shortDay: String { formatted(.dateTime.day().month(.abbreviated)) }

    /// "8:00 AM"
    var jobHour: String { formatted(date: .omitted, time: .shortened) }
}

extension Int {
    /// Minutes as "8 hours", "1 hour, 30 minutes".
    var asDuration: String {
        Duration.seconds(self * 60).formatted(.units(allowed: [.hours, .minutes], width: .wide))
    }
}

extension JobApplication {
    /// What the worker sees for this application: always icon + words.
    var displayStatus: JobStatus {
        switch syncState {
        case .pending: return JobStatus(text: "Waiting to send", icon: "clock.arrow.circlepath", tone: .pending)
        case .failed: return JobStatus(text: "Not sent", icon: "exclamationmark.triangle.fill", tone: .danger)
        case .synced:
            switch status {
            case "accepted": return JobStatus(text: "Accepted", icon: "checkmark.circle.fill", tone: .ok)
            case "rejected": return JobStatus(text: "Not selected", icon: "xmark.circle", tone: .neutral)
            case "withdrawn": return JobStatus(text: "Withdrawn", icon: "arrow.uturn.backward.circle", tone: .neutral)
            default: return JobStatus(text: "Applied", icon: "paperplane.fill", tone: .info)
            }
        }
    }

    /// The sentence that goes with the status, when there is more to say.
    var statusDetail: String? {
        switch syncState {
        case .pending: SyncCopy.pending
        case .failed: SyncCopy.reason(failureReason)
        case .synced: status == "pending" ? "The poster hasn't answered yet." : nil
        }
    }
}

/// Navigation values that aren't plain ids, so two kinds of detail can share a stack.
struct AgreementRoute: Hashable { let id: String }
struct JobRoute: Hashable { let id: String }
/// The alerts page, opened from the bell on Home.
struct AlertsRoute: Hashable {}
