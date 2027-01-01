import SwiftUI
import UIKit

/// WERK on iPhone: light and monochrome. White page, soft grey cards, ink for
/// text and the one main action, a pale blue tint around details. The logo's
/// copper is the accent: the K, the unread dot, the selected tab's icon, the
/// step a job is on and the ribbon on the hero card. It is never text on a light
/// surface (about 2.9:1); icons on a light disc use the deeper `copperDeep`.
///
/// Hex values live here once so `PaletteContrastTests` can check every pair
/// that carries text.
enum WerkPalette {
    static let ink: UInt32 = 0x0B0B0C
    static let onInk: UInt32 = 0xFFFFFF
    static let mutedOnInk: UInt32 = 0xB4B6BC
    static let page: UInt32 = 0xFFFFFF
    static let card: UInt32 = 0xF5F5F6
    static let tint: UInt32 = 0xEDF1FB
    static let line: UInt32 = 0xE3E4E8
    static let track: UInt32 = 0xC9CBD1
    static let field: UInt32 = 0x85888F
    static let muted: UInt32 = 0x5C5F67
    static let copper: UInt32 = 0xD5854D
    static let copperDeep: UInt32 = 0x96501F
    static let copperSoft: UInt32 = 0xFBEEE4
    static let paper: UInt32 = 0xE9E9E9

    static let ok: UInt32 = 0x11693B
    static let okSoft: UInt32 = 0xDDF4E5
    static let pending: UInt32 = 0x855200
    static let pendingSoft: UInt32 = 0xFFF0CC
    static let danger: UInt32 = 0xB9271B
    static let dangerSoft: UInt32 = 0xFDE8E5
    static let info: UInt32 = 0x1C5BBB
    static let infoSoft: UInt32 = 0xDFEBFC
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }

    /// Text, icons, the main button and the hero card.
    static let werkInk = Color(hex: WerkPalette.ink)
    /// Text and icons on ink.
    static let werkOnInk = Color(hex: WerkPalette.onInk)
    /// Secondary text on ink.
    static let werkMutedOnInk = Color(hex: WerkPalette.mutedOnInk)
    /// Page background.
    static let werkPage = Color(hex: WerkPalette.page)
    /// Grey cards.
    static let werkCard = Color(hex: WerkPalette.card)
    /// The pale blue frame around details and the contact card.
    static let werkTint = Color(hex: WerkPalette.tint)
    /// Hairlines and disabled buttons.
    static let werkLine = Color(hex: WerkPalette.line)
    /// The part of a tracker still to come.
    static let werkTrack = Color(hex: WerkPalette.track)
    /// Outlines of inputs: 3:1 on the page and a card (WCAG 1.4.11).
    static let werkField = Color(hex: WerkPalette.field)
    /// Secondary text on the page, a card or the tint.
    static let werkMuted = Color(hex: WerkPalette.muted)
    /// The brand's spark. Fills and dots only, never text on a light surface.
    static let werkCopper = Color(hex: WerkPalette.copper)
    /// Copper dark enough to read on a light surface: icons on `werkCopperSoft`.
    static let werkCopperDeep = Color(hex: WerkPalette.copperDeep)
    /// The pale copper behind category icons.
    static let werkCopperSoft = Color(hex: WerkPalette.copperSoft)
    /// The wordmark's off-white, on ink.
    static let werkPaper = Color(hex: WerkPalette.paper)

    // Status text. Each has a soft fill (see `StatusTone`) and always comes
    // with an icon and words, never colour alone.
    static let werkOk = Color(hex: WerkPalette.ok)
    static let werkPending = Color(hex: WerkPalette.pending)
    static let werkDanger = Color(hex: WerkPalette.danger)
    static let werkInfo = Color(hex: WerkPalette.info)
}

extension StatusTone {
    var text: Color {
        switch self {
        case .neutral: .werkInk
        case .info: .werkInfo
        case .ok: .werkOk
        case .pending: .werkPending
        case .danger: .werkDanger
        }
    }

    var fill: Color {
        switch self {
        case .neutral: .werkLine
        case .info: Color(hex: WerkPalette.infoSoft)
        case .ok: Color(hex: WerkPalette.okSoft)
        case .pending: Color(hex: WerkPalette.pendingSoft)
        case .danger: Color(hex: WerkPalette.dangerSoft)
        }
    }
}

enum WerkMetrics {
    /// Page side margin.
    static let gutter: CGFloat = 16
    /// Space between cards and sections.
    static let gap: CGFloat = 12
    static let section: CGFloat = 28
    static let cardRadius: CGFloat = 24
    static let innerRadius: CGFloat = 18
    static let buttonRadius: CGFloat = 18
}

enum WerkTheme {
    /// Plain ink titles over a page that scrolls underneath.
    @MainActor
    static func applyNavigationBarAppearance() {
        let edge = UINavigationBarAppearance()
        edge.configureWithTransparentBackground()
        let scrolled = UINavigationBarAppearance()
        scrolled.configureWithDefaultBackground()
        for appearance in [edge, scrolled] {
            appearance.largeTitleTextAttributes = [
                .font: scaled(.largeTitle, weight: .bold), .foregroundColor: UIColor(Color.werkInk),
            ]
            appearance.titleTextAttributes = [
                .font: scaled(.headline, weight: .semibold), .foregroundColor: UIColor(Color.werkInk),
            ]
        }
        UINavigationBar.appearance().scrollEdgeAppearance = edge
        UINavigationBar.appearance().standardAppearance = scrolled
        UINavigationBar.appearance().compactAppearance = scrolled
    }

    private static func scaled(_ style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
        let size = UIFontDescriptor.preferredFontDescriptor(withTextStyle: style, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).pointSize
        return UIFontMetrics(forTextStyle: style).scaledFont(for: .systemFont(ofSize: size, weight: weight))
    }
}

// MARK: Surfaces

/// Forms and sheets: white rows on the grey card colour.
struct WerkFormBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            // Ink section titles: the system's grey is under 4.5:1 here.
            .headerProminence(.increased)
            .scrollContentBackground(.hidden)
            .background(Color.werkCard)
    }
}

/// A soft grey card with a hairline, the default container on a page.
struct WerkCardModifier: ViewModifier {
    var padding: CGFloat

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.werkCard, in: .rect(cornerRadius: WerkMetrics.cardRadius))
            .overlay {
                RoundedRectangle(cornerRadius: WerkMetrics.cardRadius).strokeBorder(Color.werkLine, lineWidth: 1)
            }
    }
}

extension View {
    func werkForm() -> some View { modifier(WerkFormBackground()) }
    func werkCard(padding: CGFloat = 16) -> some View { modifier(WerkCardModifier(padding: padding)) }
}

/// A scrolling page: white, side margins, cards stacked with even gaps.
struct WerkPage<Content: View>: View {
    var spacing: CGFloat = WerkMetrics.gap
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: spacing) { content }
                .padding(.horizontal, WerkMetrics.gutter)
                .padding(.top, 8)
                .padding(.bottom, 24)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Color.werkPage)
        .scrollDismissesKeyboard(.interactively)
    }
}

// MARK: Buttons

/// The one main action on a screen: full-width ink, white text.
struct WerkPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(isEnabled ? Color.werkOnInk : Color.werkMuted)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(isEnabled ? Color.werkInk : Color.werkLine, in: .rect(cornerRadius: WerkMetrics.buttonRadius))
            .contentShape(.rect(cornerRadius: WerkMetrics.buttonRadius))
            .pressable(configuration.isPressed)
    }
}

/// A quieter full-width action next to the main one.
struct WerkSecondaryButtonStyle: ButtonStyle {
    var tone: StatusTone = .neutral
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .foregroundStyle(isEnabled ? tone.text : Color.werkMuted)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(!isEnabled ? Color.werkCard : tone == .neutral ? Color.werkPage : tone.fill, in: .rect(cornerRadius: WerkMetrics.buttonRadius))
            .overlay {
                if tone == .neutral {
                    RoundedRectangle(cornerRadius: WerkMetrics.buttonRadius).strokeBorder(Color.werkTrack, lineWidth: 1)
                }
            }
            .contentShape(.rect(cornerRadius: WerkMetrics.buttonRadius))
            .pressable(configuration.isPressed)
    }
}

/// White pills on the ink hero card.
struct WerkPillButtonStyle: ButtonStyle {
    var fullWidth = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Color.werkInk)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: 44)
            .background(Color.werkOnInk, in: Capsule())
            .contentShape(Capsule())
            .pressable(configuration.isPressed)
    }
}

/// Cards that open something: they settle under the finger.
struct WerkCardButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.pressable(configuration.isPressed, scale: 0.985)
    }
}

private struct Pressable: ViewModifier {
    let isPressed: Bool
    let scale: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .scaleEffect(isPressed && !reduceMotion ? scale : 1)
            .opacity(isPressed ? 0.85 : 1)
            .animation(.spring(duration: 0.22, bounce: 0), value: isPressed)
    }
}

private extension View {
    func pressable(_ isPressed: Bool, scale: CGFloat = 0.97) -> some View {
        modifier(Pressable(isPressed: isPressed, scale: scale))
    }
}

extension ButtonStyle where Self == WerkPrimaryButtonStyle {
    static var werkPrimary: WerkPrimaryButtonStyle { WerkPrimaryButtonStyle() }
}

extension ButtonStyle where Self == WerkSecondaryButtonStyle {
    static var werkSecondary: WerkSecondaryButtonStyle { WerkSecondaryButtonStyle() }
    static func werkSecondary(_ tone: StatusTone) -> WerkSecondaryButtonStyle { WerkSecondaryButtonStyle(tone: tone) }
}

extension ButtonStyle where Self == WerkPillButtonStyle {
    static var werkPill: WerkPillButtonStyle { WerkPillButtonStyle() }
    static var werkPillWide: WerkPillButtonStyle { WerkPillButtonStyle(fullWidth: true) }
}

extension ButtonStyle where Self == WerkCardButtonStyle {
    static var werkCard: WerkCardButtonStyle { WerkCardButtonStyle() }
}

// MARK: Brand

/// "WER" + copper "K", wide and heavy like the brand wordmark. Real text.
struct WerkWordmark: View {
    var letters: Color = .werkPaper

    var body: some View {
        (Text("WER").foregroundStyle(letters) + Text("K").foregroundStyle(Color.werkCopper))
            .font(.largeTitle.weight(.heavy).width(.expanded))
            .tracking(2)
    }
}

/// "WORK • EARN • GROW", tracked out, with copper separators.
struct WerkTagline: View {
    var body: some View {
        HStack(spacing: 10) {
            Text("WORK")
            Text("•").foregroundStyle(Color.werkCopper)
            Text("EARN")
            Text("•").foregroundStyle(Color.werkCopper)
            Text("GROW")
        }
        .font(.caption.weight(.medium))
        .tracking(4)
        .foregroundStyle(Color.werkPaper.opacity(0.8))
    }
}

/// The copper ribbon that ends the W, as a shape: round at its top left, its
/// other corners sharp.
struct WerkRibbon: Shape {
    func path(in rect: CGRect) -> Path {
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.minX + x * rect.width, y: rect.minY + y * rect.height)
        }
        var path = Path()
        path.move(to: at(0, 0.5))
        path.addLine(to: at(0.24, 0.12))
        path.addQuadCurve(to: at(0.46, 0), control: at(0.32, 0))
        path.addLine(to: at(1, 0))
        path.addLine(to: at(0.3, 1))
        path.closeSubpath()
        return path
    }
}

/// The W mark, the "WERK" wordmark and the tagline, on an ink card: the mark is
/// silver, so it needs the dark behind it. Text stays text (no text in images).
struct BrandLockup: View {
    var body: some View {
        VStack(spacing: 14) {
            Image("BrandMark")
                .resizable()
                .scaledToFit()
                .frame(maxWidth: 116)
                .accessibilityHidden(true)
            WerkWordmark()
            WerkTagline()
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .padding(.vertical, 36)
        .frame(maxWidth: .infinity)
        .background(Color.werkInk, in: .rect(cornerRadius: WerkMetrics.cardRadius))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("WERK. Work, earn, grow.")
        .accessibilityAddTraits(.isHeader)
    }
}
