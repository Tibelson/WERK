---
name: ios-screen
description: Use when adding or changing a screen in the WERK iOS app (SwiftUI, SwiftData, @Observable). Enforces HIG patterns instead of ported Material design.
---

# iOS screen

Read `.claude/rules/ios.md` and `docs/apple.md` §3–4 first. **Do not port the Android UI.** The feature set matches Android; the interface does not.

## Order of work
1. **`@Observable` view model** holding the screen's state. No SwiftUI imports in it.
2. **Read from SwiftData**, never straight from `URLSession`. `@Query` or a fetch in the view model; the API client only writes into the `ModelContext`.
3. **View** is a function of state, with actions passed in as closures.
4. **Writes** insert the local model + `OutboxOp` and call `syncEngine.kick()` — see the `offline-operation` skill.

## HIG mapping (the Android equivalent is wrong here)
| Need | Use |
|---|---|
| Main nav | `TabPages` with one `WerkTabBar`; `.werkTabBarSpace()` on each root page |
| Header | `.navigationTitle` + `.navigationBarTitleDisplayMode(.large)` |
| Primary action | Toolbar `+` button, top-right — **not** a FAB |
| Filters | `WerkSearchField` + a Filter sheet with a `Form` |
| Multi-step form | `NavigationStack` pushes + `Form` sections |
| Confirmation | `.confirmationDialog` |
| Feedback | Inline status + `.sensoryFeedback` — **not** a snackbar |
| Destructive | `role: .destructive`, `.werkSecondary(.danger)`, a dialog first |
| Refresh | `.refreshable { await sync() }` |

Icons are SF Symbols (`briefcase`, `checkmark.seal.fill`, `exclamationmark.bubble`).

## Required on every screen
- Offline banner at the top of the list: `"Offline · updated 10:42"`.
- Empty, loading and error states.
- **Dynamic Type only** — no fixed font sizes. Test at the largest accessibility size.
- VoiceOver labels that read naturally: pay as `"80 Ghana cedis per shift"`, badge as `"Verified poster"`.
- Tap targets ≥ 44×44 pt. Never signal status with colour alone — add an icon and text.
- Money via the shared formatter: integer pesewas → `GHS 80.00`.

## Low Data Mode
`NWPathMonitor` exposes `isExpensive` / `isConstrained`. When constrained, skip images and request a smaller page.

## Remember
- Agent mode is **Android-only** in the MVP. Don't build it here.
- iOS gives no guarantee on background task timing — sync on foreground and show honest `Pending` states.

## Test
View model tests with a mock `URLProtocol`, SwiftData in-memory container for persistence. See the `write-tests` skill.
