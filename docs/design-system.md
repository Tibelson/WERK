# WERK design system: one brand, three native apps

The brand comes from `docs/themes.png`: **simple · modern · bold**. It is dark-first, with an ink background, charcoal surfaces, white type and **one copper accent**.

The values live in one file, [`design/tokens.json`](../design/tokens.json). Every platform copies them into its own theme. When a value changes, change it there first, then in the three theme files below.

## What is the same everywhere, and what is not

**The same on iOS, Android and web.** Someone who switches between them should feel it is one product:

- **Colours:** ink background, surface cards, copper accent. Status colours always come with an icon and words.
- **Brand:** the W mark, the **WER**K wordmark with a copper K (always real text), and the WORK • EARN • GROW tagline.
- **Primary action:** a full-width copper pill with dark text. White text on copper fails contrast, at about 2.9:1. When disabled it is faded copper with muted text, because dark text on faded copper is only about 1.5:1.
- **Money:** `GHS 80.00 / shift` in copper, from integer pesewas.
- **Words:** the same labels on every platform. These include "Waiting to send", "Confirm job done", "Report a problem" and the job code.
- **Icon:** the W mark on ink.
- **Theme:** dark only.

**Native on each platform.** This follows `apple.md` §3 and `android.md` §3: the brand is shared, the controls are not.

| | iOS | Android | Web |
|---|---|---|---|
| Navigation | Tab bar, large titles, swipe back | Material 3 bottom navigation bar, top app bar, system back | Header nav (desktop), bottom-friendly layout on phones |
| Components | SwiftUI `Form`, `.searchable`, sheets | Material 3 components themed with the brand colours | Semantic HTML + Tailwind |
| Display type | SF Pro Expanded, heavy | Roboto Black, slight tracking | system-ui 800, `font-stretch: expanded` |
| Theme file | `ios/Werk/Core/DesignSystem/Theme.swift` | `android/app/src/main/java/com/werk/core/ui/theme/Theme.kt` + `res/values/` | `web/src/app/globals.css` (`@theme`) |

## Tokens

| Token | Value | Use |
|---|---|---|
| ink | `#060708` | Page background |
| surface | `#181919` | Cards, rows, inputs |
| charcoal | `#292A2C` | Borders, separators, raised surfaces |
| paper | `#E9E9E9` | Text and icons |
| muted | `#A3A3A6` | Secondary text |
| copper | `#D5854D` | The one accent: actions, links, selection, money |
| onCopper | `#060708` | Text on copper |
| fieldOutline | `#66676B` | Text-field and unselected-control borders (3:1 needed; charcoal is only for dividers) |
| ok / pending / danger / info | `#5FCB8A` / `#F5C451` / `#F2777A` / `#7AB3F0` | Status, with icon and words |

**Contrast:**
- copper on ink ≈ 7:1, and copper on surface ≈ 5:1;
- paper on ink is above 15:1;
- every status colour is at least 7:1 on ink.

All meet WCAG AA for normal text.

## Rules

1. **One copper thing per screen.** Copper marks the main action or the money. If everything is copper, nothing is.
2. **Text is text.** The wordmark and tagline are never images, so they scale, translate and read aloud (accessibility-check skill).
3. **System fonts only.** A downloaded font is data the user pays for (`architecture.md` §1).
4. **Status is never colour alone.** Use the colour, an icon and words: "✓ Accepted", "⏳ Waiting to send".
5. **The budgets still apply.** The brand mark is one small image per platform, there are no images in lists, and first-load JS on the web stays under 200 KB.
