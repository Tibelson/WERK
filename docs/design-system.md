# WERK design system: one brand, three native apps

Light and monochrome, on every platform: a white page, soft grey cards with a hairline, **one ink card and ink buttons**, and copper only as the brand's spark. It replaced the dark copper theme on 30 December 2026. The mark and wordmark still come from `docs/themes.png`.

The values live in one file, [`design/tokens.json`](../design/tokens.json). Every platform copies them into its own theme. When a value changes, change it there first, then in the three theme files below.

## What is the same everywhere, and what is not

**The same on iOS, Android and web.** Someone who switches between them should feel it is one product:

- **Colours:** the tokens below. Status always comes with an icon and words.
- **Brand:** the W mark, the **WER**K wordmark with a copper K (always real text), and the WORK • EARN • GROW tagline. The mark is silver, so it only ever sits on ink: the launch tile, the sign-in card, the app icon.
- **Loading screen (iOS):** a white page with the mark on an ink tile, exactly where the system launch screen puts it. The wordmark opens beneath, then three bars fill copper over WORK, EARN and GROW. About 1.6 s; a tap skips it, and Reduce Motion shows it finished. Android and web still have the earlier one.
- **Primary action:** one ink button per screen, with white text.
- **Money:** `GHS 80.00 / shift`, bold ink with the unit in grey, from integer pesewas.
- **Progress:** the step tracker (Accepted, Work done, Paid), the status chip and the timeline. The rules are in [Progress and status](#progress-and-status).
- **Words:** the same labels on every platform. These include "Waiting to send", "Confirm job done", "Report a problem", "Kind of work" and the job code.

**Native on each platform.** This follows `apple.md` §3 and `android.md` §3: the brand is shared, the controls are not.

| | iOS | Android | Web |
|---|---|---|---|
| Navigation | One floating pill bar over `TabPages`, large titles, swipe back | Floating pill bar, top app bar, system back | Floating pill nav |
| Components | Cards on a scrolling page; SwiftUI `Form` in sheets | Material 3 components themed with the tokens | Semantic HTML + Tailwind |
| Type | SF Pro (Dynamic Type); Expanded only for the wordmark | Roboto (sp) | system-ui (rem) |
| Theme file | `ios/Werk/Core/DesignSystem/Theme.swift` | `android/app/src/main/java/com/werk/core/ui/theme/Theme.kt` + `res/values/` | `web/src/app/globals.css` (`@theme`) |

## Tokens

| Token | Value | Use |
|---|---|---|
| ink | `#0B0B0C` | Text, the main button, the hero card, finished steps |
| onInk / mutedOnInk | `#FFFFFF` / `#B4B6BC` | Text on ink |
| page | `#FFFFFF` | Page background |
| card | `#F5F5F6` | Cards; the page behind forms |
| tint | `#EDF1FB` | Frame around details, contact card; icon discs on Android and web |
| line / track | `#E3E4E8` / `#C9CBD1` | Hairlines / steps still to come |
| field | `#85888F` | Outlines of inputs and unselected radios (3:1, WCAG 1.4.11) |
| muted | `#5C5F67` | Secondary text |
| copper | `#D5854D` | The K, the unread dot, rating stars. iOS also: the current step (ink centre), the selected tab's icon, the loading bars, the hero card's ribbon |
| copperDeep | `#96501F` | Icons on copperSoft (5.3:1). iOS only so far |
| copperSoft | `#FBEEE4` | Icon discs: kinds of work, empty states. iOS only so far |
| ok / pending / danger / info | `#11693B` / `#855200` / `#B9271B` / `#1C5BBB` | Status text, each on its own soft fill, with an icon and words |

Every text pair is at least 4.5:1 (WCAG AA). On iPhone, `PaletteContrastTests` fails if one drops under that.

## Progress and status

Each platform works these out in one place (`JobProgress` on iOS and Android, `lib/progress.ts` on the web), so Home, the lists and the agreement never disagree.

- The tracker has exactly one current step: the first that isn't finished. Only finished steps have a bold title. The line under the current step says who it waits for.
- The agreement's chip, first match wins:

| When | Worker sees | Poster sees |
|---|---|---|
| A report is open | On hold | On hold |
| An action is still on the phone (apps) | Waiting to send | Waiting to send |
| Done, worker confirmed the payment | Completed | Completed |
| Done, poster marked it paid | Confirm you were paid | Marked paid |
| Done, not marked paid | Awaiting payment | Mark as paid |
| Only this side confirmed | Waiting for poster | Waiting for worker |
| The other side confirmed, or the time is over | Confirm it's done | Confirm it's done |
| Before the start / after it | Upcoming / In progress | Upcoming / In progress |

## Rules

1. **One ink action per screen.** Copper is never text and never a button: on white it is only about 2.9:1.
2. **Text is text.** The wordmark and tagline are never images, so they scale, translate and read aloud (accessibility-check skill).
3. **System fonts only.** A downloaded font is data the user pays for (`architecture.md` §1).
4. **Status is never colour alone.** Use the colour, an icon and words: "✓ Accepted", "⏳ Waiting to send".
5. **The budgets still apply.** The brand mark is one small image per platform, there are no images in lists, and first-load JS on the web stays under 200 KB.
