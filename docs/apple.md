# WERK — Apple (iOS) Build

> The iOS app has the **same features and the same API** as Android, but a **different UI** that follows Apple's Human Interface Guidelines (HIG). Do not copy the Material design over. iPhone users expect iOS patterns.

---

## 1. Stack

| Concern | Choice |
|---|---|
| Language | Swift |
| UI | **SwiftUI** |
| Min iOS | iOS 17 (lets us use SwiftData and `@Observable`) |
| Architecture | MVVM with `@Observable` view models; feature folders |
| Local DB | **SwiftData** (source of truth for UI) |
| Networking | `URLSession` + `async/await` + `Codable` (no third-party networking libs) |
| Background sync | Sync on app foreground + `BGAppRefreshTask` + push-triggered refresh |
| Secure storage | **Keychain** for tokens |
| Push | APNs (directly or via Firebase Cloud Messaging for one backend path) |
| Maps | "Open in Maps" via `MKMapItem` / Apple Maps URL. No embedded map in MVP. |

## 2. Requirements & practical notes

- A **Mac with Xcode** is required. Plan who on the team owns the iOS build.
- You can run on a physical iPhone with a free Apple ID (provisioning expires after a few days, so re-install before the demo). **TestFlight and push notifications need a paid Apple Developer Program membership.** If nobody has one, demo push on Android and use local notifications on iOS.
- Use the **iOS Simulator** for most development. Use the Network Link Conditioner (Xcode additional tools) to simulate poor networks.

## 3. iOS vs Android UI differences (what changes)

| Element | Android (Material 3) | iOS (HIG) |
|---|---|---|
| Main navigation | Floating pill bar (`WerkNavBar`) | One floating pill bar (`WerkTabBar`) over `TabPages` and SF Symbols |
| Screen header | `TopAppBar` | Large title `.navigationTitle` + `.navigationBarTitleDisplayMode(.large)` |
| Primary action "Post a job" | Extended FAB | Toolbar **+** button (top-right) |
| Filters | `FilterChip` row | Search pill with a **Filter** button (sheet) + category pills |
| Multi-step form | Custom wizard with back gesture | `NavigationStack` pushes; `Form` with sections |
| Confirmation | Dialog | `.confirmationDialog` (action sheet) |
| Feedback | Snackbar | Inline status + haptic (`.sensoryFeedback`) |
| Destructive actions | Red text button | `role: .destructive` buttons, swipe actions in lists |
| Back | System back gesture | Edge-swipe back + nav bar back button |
| Icons | Material Symbols | **SF Symbols** (`briefcase`, `checkmark.seal`, `exclamationmark.bubble`) |
| Typography | Roboto, M3 type scale | San Francisco via Dynamic Type styles (`.headline`, `.body`) |

## 4. Screens

```
Worker: [Home (house)] [Jobs (briefcase)] [My Work (checklist)] [Profile (person.crop.circle)]
Poster: [Home] [My Jobs (briefcase)] [Profile]
Alerts open from the bell on Home.

Home
  - Hello + area, bell with an unread dot
  - Ink card: pay recorded as received (worker) or paid (poster). A record, never a balance
  - Current job with its tracker; jobs for you / your jobs

Onboarding (full-screen cover)
  - Phone → OTP (textContentType(.oneTimeCode) gives QuickType autofill from SMS)
  - Role: Find work / Get help
  - Area + categories (multi-select List)

Jobs
  - NavigationStack, large title "Jobs"
  - Search pill (title, area, job code) + Filter → sheet with Form (category, area, min pay)
  - List rows: title, pay, area · date, checkmark.seal.fill if verified
  - Offline: a small banner at the top of the list "Offline · updated 10:42"
  - .refreshable { await sync() } (pull to refresh)
  - Detail → "Apply" button (borderedProminent) → state "Pending sync" when offline

My Work
  - Segmented Picker: Applied / Upcoming / Completed
  - Upcoming detail: agreement terms (Form sections), "Call", "Directions",
    "Confirm Job Done", "Report a Problem" (swipe action too)

Post a Job (poster) – toolbar +
  - Form sections: What · Where · When & Pay · Review
  - Draft saved in SwiftData on every change

Applicants (poster)
  - List with swipe actions: Accept (green) / Reject (destructive)

Profile
  - Verification row → camera capture (PhotosPicker / camera) → upload
  - Data Saver toggle, Delete Account (destructive, confirmationDialog)
```

Agent mode is **Android-only** in the MVP (agents use cheaper Android devices). Note this in the report.

## 5. Offline-first implementation

```
View  ←  @Observable ViewModel  ←  Repository  ←  SwiftData ModelContext (source of truth)
                                        │
                                        ├── APIClient (URLSession async/await)
                                        └── Outbox (SwiftData model) → SyncEngine (actor)
```

**Models:**
```swift
@Model final class Job { @Attribute(.unique) var id: String; var title: String; var payPesewas: Int; ... }
@Model final class OutboxOp {
    @Attribute(.unique) var id: UUID   // idempotency key
    var type: String                   // "APPLY", "COMPLETE", "REPORT", "RATE"
    var payload: Data
    var createdAt: Date
    var attempts: Int
}
```

**Apply flow:**
```swift
func apply(to job: Job) async {
    let op = OutboxOp(id: UUID(), type: "APPLY", payload: try! JSONEncoder().encode(["jobId": job.id]))
    context.insert(MyApplication(id: op.id.uuidString, jobId: job.id, status: .pendingSync))
    context.insert(op)
    try? context.save()
    await syncEngine.kick()   // tries now; no-op if offline
}
```

**SyncEngine (actor):**
- `NWPathMonitor` watches connectivity and kicks a sync when the path becomes `.satisfied`
- Sends outbox batches to `POST /v1/sync` and pulls `GET /v1/sync/changes?since=`
- Triggers: app enters foreground (`scenePhase == .active`), pull-to-refresh, connectivity regained, silent push (`content-available`), `BGAppRefreshTask`

**iOS caveat:** iOS does **not guarantee** when background tasks run. Unlike Android's WorkManager, a queued op may wait until the user opens the app. Mitigations:
- Sync immediately on foreground
- Show clear "Pending" states
- Use a background `URLSession` for the ID-photo upload so it finishes even if the app is suspended

`NWPathMonitor` also exposes `isExpensive` / `isConstrained` (Low Data Mode). Respect Low Data Mode: skip images and use a smaller page size.

## 6. USSD & SMS bridges

- "No data? Use USSD" → `tel:` URL with the short code. **iOS restricts some characters in `tel:` links (`*` and `#`)**, so dialling may not work from a link. Fallback: show the code large with a **Copy** button and the instruction "Open Phone and dial *XXX#".
- OTP autofill: `TextField(...).textContentType(.oneTimeCode)`
- Show the job **short code** (J4821) on detail screens

## 7. Accessibility

- Use Dynamic Type styles only (no fixed font sizes); test at the largest accessibility sizes
- VoiceOver labels for pay ("80 Ghana cedis per shift") and badges ("Verified poster")
- Minimum 44×44 pt tap targets
- Don't rely on color alone for status (add an icon + text)

## 8. Project structure

```
ios/Werk/
  App/            WerkApp.swift (ModelContainer, scenePhase sync), RootView.swift
  Core/
    Networking/   APIClient.swift, Endpoints.swift, Auth/KeychainStore.swift
    Persistence/  Models.swift (SwiftData), Outbox.swift
    Sync/         SyncEngine.swift, NetworkMonitor.swift
    DesignSystem/ Colors.swift, Badge.swift
  Features/
    Onboarding/
    Jobs/         JobsView.swift, JobDetailView.swift, JobsViewModel.swift, FilterSheet.swift
    MyWork/
    PostJob/
    Applicants/
    Profile/
```

## 9. Testing

- XCTest / Swift Testing for view models + SyncEngine with a mock `URLProtocol`
- SwiftData in-memory container for persistence tests
- **Offline test:** Simulator + Network Link Conditioner "100% Loss" → apply → restore → verify exactly one server application
- XCUITest for apply → confirm completion

## 10. Build & release (course)

- Run on Simulator + one physical iPhone for the demo
- If someone has a paid developer account: TestFlight build + real push. Otherwise use local notifications for the demo and state this limitation in the report.
