import SwiftUI
import UIKit

/// WERK brand, from `docs/themes.png`: "simple · modern · bold".
/// Values mirror `design/tokens.json`, shared with Android and web (`docs/design-system.md`).
/// Dark-first — ink background, charcoal surfaces, white type, one copper accent.
///
/// Contrast (WCAG): copper on ink ≈ 7:1, copper on charcoal ≈ 5:1, so copper is
/// fine for text and icons. White on copper is only ≈ 2.9:1, so anything filled
/// with copper (the primary button) carries **ink** text instead.
extension Color {
    /// The accent. Also `AccentColor` in the asset catalog, so system controls follow it.
    static let werkCopper = Color(red: 0xD5 / 255, green: 0x85 / 255, blue: 0x4D / 255)
    /// Page background.
    static let werkInk = Color(red: 0x06 / 255, green: 0x07 / 255, blue: 0x08 / 255)
    /// Grouped rows and cards.
    static let werkSurface = Color(red: 0x18 / 255, green: 0x19 / 255, blue: 0x19 / 255)
    /// Raised surfaces and separators.
    static let werkCharcoal = Color(red: 0x29 / 255, green: 0x2A / 255, blue: 0x2C / 255)
    /// Body text on ink.
    static let werkPaper = Color(red: 0xE9 / 255, green: 0xE9 / 255, blue: 0xE9 / 255)

    /// Secondary text on ink (≥ 7:1). Prefer the system `.secondary` style in
    /// lists and forms; use this where a fixed brand grey is needed.
    static let werkMuted = Color(red: 0xA3 / 255, green: 0xA3 / 255, blue: 0xA6 / 255)

    // Status colours, shared with Android and web (design/tokens.json). Always
    // paired with an icon and words, never colour alone.
    /// Waiting to send / under review. Yellow, so it never reads as the copper accent.
    static let werkPending = Color(red: 0xF5 / 255, green: 0xC4 / 255, blue: 0x51 / 255)
    /// Accepted, confirmed, verified.
    static let werkOk = Color(red: 0x5F / 255, green: 0xCB / 255, blue: 0x8A / 255)
    /// Rejected, report open, errors.
    static let werkDanger = Color(red: 0xF2 / 255, green: 0x77 / 255, blue: 0x7A / 255)
    /// Neutral notices.
    static let werkInfo = Color(red: 0x7A / 255, green: 0xB3 / 255, blue: 0xF0 / 255)
}

enum WerkTheme {
    /// Navigation titles in SF Pro Expanded, bold — the brand's wide, square
    /// wordmark — while still scaling with Dynamic Type.
    @MainActor
    static func applyNavigationBarAppearance() {
        let appearance = UINavigationBarAppearance()
        appearance.configureWithTransparentBackground()
        appearance.largeTitleTextAttributes = [
            .font: expanded(.largeTitle, weight: .heavy),
            .foregroundColor: UIColor(Color.werkPaper),
        ]
        appearance.titleTextAttributes = [
            .font: expanded(.headline, weight: .bold),
            .foregroundColor: UIColor(Color.werkPaper),
        ]
        UINavigationBar.appearance().standardAppearance = appearance
        UINavigationBar.appearance().scrollEdgeAppearance = appearance
        UINavigationBar.appearance().compactAppearance = appearance
    }

    private static func expanded(_ style: UIFont.TextStyle, weight: UIFont.Weight) -> UIFont {
        let base = UIFont.preferredFont(forTextStyle: style)
        let descriptor = base.fontDescriptor.addingAttributes([
            .traits: [UIFontDescriptor.TraitKey.width: UIFont.Width.expanded.rawValue,
                      UIFontDescriptor.TraitKey.weight: weight.rawValue],
        ])
        return UIFontMetrics(forTextStyle: style).scaledFont(for: UIFont(descriptor: descriptor, size: base.pointSize))
    }
}

/// Ink page behind lists and forms (the system's black is close, but not the brand's).
struct WerkBackground: ViewModifier {
    func body(content: Content) -> some View {
        content
            .scrollContentBackground(.hidden)
            .background(Color.werkInk)
    }
}

extension View {
    func werkBackground() -> some View { modifier(WerkBackground()) }
}

/// The primary action: a full-width copper capsule with ink text (contrast ≈ 7:1).
struct WerkPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline.width(.expanded))
            // Disabled: muted text, because ink on 35% copper is only ~1.5:1.
            .foregroundStyle(isEnabled ? Color.werkInk : Color.werkMuted)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(Color.werkCopper.opacity(isEnabled ? 1 : 0.35), in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.3), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == WerkPrimaryButtonStyle {
    static var werkPrimary: WerkPrimaryButtonStyle { WerkPrimaryButtonStyle() }
}

/// "WER" + copper "K", wide and heavy like the brand wordmark. Real text.
struct WerkWordmark: View {
    var body: some View {
        (Text("WER").foregroundStyle(Color.werkPaper) + Text("K").foregroundStyle(Color.werkCopper))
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

/// The W mark, the "WERK" wordmark and the tagline. Text stays text (no text in
/// images), so it scales, translates and reads aloud.
struct BrandLockup: View {
    var body: some View {
        VStack(spacing: 14) {
            Image("BrandMark")
                .resizable()
                .scaledToFit()
                .frame(maxWidth: 132)
                .accessibilityHidden(true)
            WerkWordmark()
            WerkTagline()
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("WERK. Work, earn, grow.")
        .accessibilityAddTraits(.isHeader)
    }
}
