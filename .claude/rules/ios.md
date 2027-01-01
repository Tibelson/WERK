---
paths:
  - "ios/**"
---
# iOS rules (full guide: docs/apple.md)

- SwiftUI, iOS 17+, SwiftData, `@Observable` view models, `async/await` URLSession. No third-party networking.
- Follow Apple's Human Interface Guidelines. **Do not copy the Material UI from Android.** Use the one `WerkTabBar` over `TabPages` (`.werkTabBarSpace()` on each root), large titles, toolbar "+", `.confirmationDialog` and SF Symbols.
- Light theme: `docs/design-system.md`. Pages are `WerkPage` with cards, sheets are `Form` + `.werkForm()`. Actions are visible buttons, not swipes. One `.werkPrimary` per screen. Job state comes from `JobProgress`.
- Dynamic Type text styles only. VoiceOver labels on pay and badges. 44pt tap targets.
- Writes go through SwiftData + `OutboxOp`, then `SyncEngine.kick()`. Sync on foreground and when connectivity returns (`NWPathMonitor`).
- Don't rely on background tasks running. Always show `Pending` state clearly.
- The USSD code is shown with a Copy button (`tel:` links can't dial `*`/`#`).
- Tokens go in the Keychain only.
- Code against the mock API at `http://localhost:4010` until the real backend endpoint exists.
