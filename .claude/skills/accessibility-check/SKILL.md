---
name: accessibility-check
description: Use before finishing any WERK UI work on Android, iOS or web, and when a screen shows status, money or a verification badge.
---

# Accessibility check

WERK's users include people on cheap devices with large system fonts, people with low vision, and people who will never read English as a first language. Accessibility here is reach, not compliance theatre.

## Applies everywhere
- **Status is never colour alone.** Pair every state with an icon *and* text — "Verified ✓", "Pending sync", "Not paid". A red dot alone is invisible to a colour-blind user and meaningless in bright sunlight.
- **Money is read out in full.** Screen readers must say "80 Ghana cedis per shift", not "GHS80/shift".
- **Every icon-only button has a label.** A bare `briefcase` icon tells a screen reader nothing.
- **No text in images.** It can't be translated, scaled or read aloud.
- Don't block or hijack the platform's own back/dismiss gesture.

## Android
- Touch targets ≥ **48dp**.
- `contentDescription` on every icon and image; `null` only for genuinely decorative ones.
- Support font scaling to **200%** — test it. Fixed-height rows with text inside are the usual breakage.
- All strings in `strings.xml`, ready for Twi/Ga/Ewe.
- Check with TalkBack on the apply and confirm-completion flows.

## iOS
- Tap targets ≥ **44×44 pt**.
- **Dynamic Type styles only** (`.headline`, `.body`) — no fixed font sizes. Test at the largest accessibility size.
- VoiceOver labels on badges and pay; group related elements so a row reads as one sensible sentence.
- Check with VoiceOver on the apply and confirm-completion flows.

## Web
- Real `<button>` and `<a>` elements — never a clickable `<div>`.
- Every form field has a `<label>`. Errors are associated with their field, not just coloured red.
- Visible focus rings; full keyboard reachability. Admin verification and report queues are keyboard-heavy staff tools, so tab order matters.
- Headings in order; one `<h1>` per page.

## USSD is accessibility too
The USSD flow is what makes WERK reachable for Kojo on a feature phone. Numbered options, ≤ 160 chars, ≤ 5 screens. Don't let a feature exist only in the apps if a worker needs it to get paid — see the `ussd-screen` skill.

## Before you finish
Pick the screen's primary action and confirm it works: with a screen reader, at the largest font size, and without relying on colour. If any of the three fails, the screen isn't done.
