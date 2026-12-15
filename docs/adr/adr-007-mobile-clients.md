# ADR-007: Mobile Clients — Two Native Apps

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | Two native apps: Android in Kotlin + Jetpack Compose + Room + WorkManager, iOS in SwiftUI + SwiftData + `@Observable`. No shared cross-platform codebase. |
| **Related docs** | `architecture.md` §1 (constraints), §3 (stack), §8.1–8.2 (offline, agent mode); `research.md` §3 (personas), §5 (scope); `android.md`; `apple.md`; `.claude/rules/android.md`, `ios.md`; `performance-budget` skill; `build-stages.md` Stages 5 and 6; ADR-001, ADR-005 |
| **References** | Apple, *Human Interface Guidelines*. https://developer.apple.com/design/human-interface-guidelines/ · Android Developers, *Build an offline-first app*. https://developer.android.com/topic/architecture/data-layer/offline-first |

---

## 1. Context

Most WERK smartphone users are on budget Android phones (Ama in `research.md` §3). A smaller group uses iPhones (Efua). Both apps must browse, apply, confirm completion, report and rate **offline**, and sync through `POST /v1/sync` and `GET /v1/sync/changes` (`architecture.md` §8.1). Android also carries **agent mode**: offline registration of workers who cannot sign themselves up (§8.2).

The choice is whether to write each platform natively or to share one codebase across both. This is hard to reverse: every screen, the local database and the sync engine are built on whatever is chosen.

## 2. Architectural drivers

1. **Android download under 10 MB** (`android.md` §2, `performance-budget`). Users pay for the download and have little storage.
2. **Low-end Android first:** minSdk 24 (Android 7.0), cold start under 3 s on a low-end device, little RAM.
3. **Offline-first, with the local database as the source of truth** for the UI and an outbox whose UUID is the idempotency key (`AGENTS.md` rule 4). One offline apply must give exactly one server application.
4. **iOS must feel native:** HIG patterns, not ported Material: `TabView`, large titles, toolbar **+**, `.searchable`, swipe actions, `.confirmationDialog`, SF Symbols, Dynamic Type (`apple.md` §3, `rules/ios.md`).
5. **Background sync must be as reliable as the platform allows.** Android can run queued work later (WorkManager); iOS does not promise background time (`apple.md` §5).
6. **Agent mode is Android-only** (`apple.md` §4). Agents use cheaper Android devices.
7. **Same contract, same states** as web and USSD (ADR-001 driver 5).
8. **A small student team, one semester**, with the web and backend also to build. Whatever is chosen, two platforms' code has to be maintained.
9. **No paid Apple Developer account** is available. Push and TestFlight need one (`apple.md` §2, `build-stages.md` toolchain table).

## 3. Scenario used for every option

Ama, in Kumasi, has a 2 GB Android 7 phone and no data left. She opens WERK, sees the cached job list ("Offline · updated 10:42"), and applies to **J4821** (Weekend waiter, GHS 80/shift). Hours later her phone gets a signal. Efua, on an iPhone, filters jobs to Adum from GHS 60 and applies to the same job. Mr. Mensah accepts both.

## 4. Option A: Two native apps (selected)

```mermaid
flowchart TB
  subgraph AND[Android: Kotlin + Compose + Material 3]
    AUI[Compose screens] --> AVM[ViewModel StateFlow] --> AREPO[Repository]
    AREPO --> ROOM[(Room: jobs, agreements,<br/>outbox, sync_meta)]
    ROOM --> WM[SyncWorker<br/>WorkManager, CONNECTED]
  end
  subgraph IOS[iOS: SwiftUI, HIG]
    IUI[SwiftUI views] --> IVM[@Observable models]
    IVM --> SD[(SwiftData: Job, OutboxOp,<br/>Agreement, AlertItem)]
    SD --> SE[SyncEngine actor<br/>foreground, NWPathMonitor,<br/>every 15 s while pending]
  end
  WM -- POST /v1/sync, GET /v1/sync/changes --> API[WERK REST API<br/>openapi.yaml]
  SE -- same endpoints --> API
```

**Android, as built** (`android/`, Stage 5): Kotlin 2.2, Compose + Material 3, minSdk 24, target 36. Room is the source of truth (migrations 1→4, never destructive). A `SyncWorker` on WorkManager with a `CONNECTED` constraint and exponential backoff pushes the outbox, then pulls changes; a 15-minute periodic pull runs too. Dependencies are kept small and each is justified: OkHttp + kotlinx.serialization (no Retrofit), Room, WorkManager, Navigation-Compose, material-icons-core, desugar_jdk_libs. Not used: Hilt (DI is done by hand in `AppContainer`), Coil, the Firebase SDK and CameraX. **Release APK with R8 + resource shrinking: 1.98 MB** against the 10 MB budget. 40 unit tests.

**iOS, as built** (`ios/`, Stage 6): SwiftUI, SwiftData, `@Observable`, iOS 17 minimum, Swift 6 with complete concurrency checking, `URLSession` only. **No third-party packages** (`ios/project.yml` declares none). `SyncEngine` is an actor with its own `ModelContext`. It sends batches of 50 and deletes an op only when the server answers for it. 62 Swift Testing tests. Simulator only.

**Walkthrough.**
1. Ama taps Apply. In one Room transaction the app writes an `applications` row (`pending_sync`) and an `OutboxOp` whose UUID is both the application id and the idempotency key. The screen shows *Pending sync*.
2. When her phone reconnects, WorkManager runs the queued `SyncWorker`, even if WERK is closed (unless she force-stopped it). The server records the key in `sync_ops`, so a retry cannot create a second application. Mandatory offline test: **one** server row.
3. Efua's filter sheet (`JobsFilter`) builds the `GET /v1/jobs` query and filters the local SwiftData list too, so it works offline. Apply inserts the row and the `OutboxOp` in one save, then `SyncEngine.kick()`. If she locks her phone before it sends, iOS may not run it until she opens WERK again. The screen says *Waiting to send* until the server answers.
4. When Mr. Mensah accepts, both apps pull the agreement on their next sync. iOS turns it into a "You got the job" alert. Android has no Alerts tab yet (see §10).

## 5. Option B: Flutter (one Dart codebase)

One Dart app drawn by Flutter's own rendering engine on both platforms. Offline would use a SQLite package (sqflite or drift) for the local store and the `workmanager` plugin for Android background work. Material widgets on Android, Cupertino widgets on iOS.

```mermaid
flowchart TB
  DART[Dart: screens, view models,<br/>repository, outbox, sync] --> DB[(SQLite via drift/sqflite)]
  DART --> ENG[Flutter engine<br/>bundled in each app]
  ENG --> ANDR[Android APK]
  ENG --> IPA[iOS app]
  DB -- POST /v1/sync --> API[WERK REST API]
```

**Walkthrough.** Ama's apply would run through the same Dart outbox on both phones. That is the real gain: one sync engine, written and tested once. But her APK carries the Flutter engine and the Dart runtime before any WERK code, and a minimal Flutter release app is already several MB per CPU architecture. That uses a large share of driver 1's budget; Option A's whole app is 1.98 MB. Efua's iPhone would show Cupertino widgets, which imitate iOS controls rather than being them. To meet `apple.md` (a different navigation structure, toolbar **+** instead of a FAB, swipe actions, sheets), the team would still write a second widget tree for iOS. Shared code would shrink to the data and sync layers.

## 6. Option C: React Native (variant: Kotlin Multiplatform)

**React Native.** TypeScript UI rendered with native views, the Hermes JS engine, SQLite (e.g. op-sqlite or WatermelonDB) for offline data, and a background-fetch module for sync. It has a real advantage here: the team already writes TypeScript for the backend and web, and the app could reuse the types generated from `openapi.yaml`. Costs: the JS engine and bridge add to the APK and to cold start on a 2 GB Android 7 phone; background sync and the camera/photo picker depend on community native modules; and as with Flutter, HIG-correct iOS screens mean writing separate components per platform.

**Variant: Kotlin Multiplatform (KMP).** Share only the data layer (API client, outbox, sync engine, SQLDelight database) in Kotlin. Keep native UIs: Compose on Android, SwiftUI on iOS. This keeps driver 4 and shares the part that is hardest to get right twice. Costs: SwiftData would be replaced by SQLDelight on iOS; Swift code would call Kotlin/Native through generated Objective-C-style headers, which do not fit cleanly with Swift 6 strict concurrency; the iOS developer would build and debug Gradle from Xcode; and two-platform sync bugs would move into one place that only Kotlin readers can fix.

## 7. Comparison

| Design consideration | A: Two native apps | B: Flutter | C: React Native | C′: KMP (shared data, native UI) |
|---|---|---|---|---|
| Android download (budget 10 MB) | 1.98 MB measured | Engine alone is several MB | JS engine + bridge added | Small, Kotlin is native on Android |
| Low-end Android cold start | Native, no extra runtime | Engine start-up | JS engine start-up | Native |
| Offline store as source of truth | Room / SwiftData, platform-standard | SQLite package | SQLite package | SQLDelight on both |
| Background sync | WorkManager; iOS foreground + triggers | Plugins over the same APIs | Community modules | Native schedulers, shared engine |
| iOS feels native (HIG) | Yes, SwiftUI | Imitation (Cupertino); second widget tree needed | Native views, but separate components needed | Yes, SwiftUI |
| Agent mode Android-only | Just not built on iOS | Needs platform branching | Needs platform branching | Native UI, so just not built on iOS |
| Code written once | Nothing; API client and sync twice | UI (if one look), data, sync | Most logic; types shareable with web | Data + sync |
| Third-party dependencies | Few on Android, none on iOS | Flutter + plugins | RN + native modules | KMP toolchain + SQLDelight + Ktor |
| Team ramp-up | Kotlin and Swift (one owner each) | Dart, new to all | TypeScript, already known | Kotlin for both owners |
| Tooling risk for a semester | Low (first-party) | Medium | Medium | Medium–high (Swift interop) |

## 8. Decision

Build **two native apps**. Android: Kotlin, Jetpack Compose, Material 3, Room, WorkManager, minSdk 24. iOS: SwiftUI, SwiftData, `@Observable`, iOS 17, `URLSession`, no third-party packages. Each app implements the outbox and sync contract on its own, against `openapi.yaml`.

## 9. Rationale

- **Driver 1 and 2 (size, low-end).** The native Android app is 1.98 MB released, about a fifth of the budget, with no runtime to start before the first screen. Flutter and React Native both ship a runtime inside the APK; on the phones in `research.md` that cost is paid in data, storage and start-up.
- **Driver 4 (native iOS).** `apple.md` asks for a different UI, not a re-skinned one. A cross-platform toolkit would still need two UI trees, so the saving would be limited to data and sync code.
- **Driver 3 and 5 (offline).** Room + WorkManager and SwiftData + an actor are what each platform's own guidance uses, and they behave the way each OS schedules work. The difference between the two platforms (Android runs queued work later, iOS often does not) is visible in the code instead of hidden behind a plugin.
- **Driver 6 (agent mode).** Android-only features need no platform branching; they simply do not exist in the iOS project.
- **Driver 8 (team).** The work divides into two owners with first-party tools and documentation. Kotlin Multiplatform was the strongest alternative, because it would share the sync engine. It was rejected for this semester: the Swift interop and build-tooling risk falls on the one iOS developer, and SwiftData would have to go.

## 10. Consequences

**Positive**
- Android stays far inside its size budget (1.98 MB of 10 MB), with few dependencies, each justified.
- iOS uses system controls and follows HIG, with no third-party code to audit or update.
- Each app's offline behaviour fits its OS: WorkManager on Android; foreground, connectivity and pull-to-refresh triggers on iOS.
- Both apps were checked against the same backend: one offline apply gives one server row on each platform.

**Negative**
- **Two codebases.** About 5,900 lines of Kotlin and 4,800 lines of Swift in the apps (plus 1,100 and 950 lines of tests). The API client, DTOs, outbox and sync engine are written twice, by hand. Unlike the web (ADR-006), neither is generated from `openapi.yaml`, so contract drift is caught by tests and the `contract-checker` agent, not by the compiler.
- **Every feature is built and tested twice**, and the two apps drift. Gaps today, from `build-stages.md` and the code:
  - Android has no Alerts tab (`android.md` §3 lists one; the iOS app has it) and no job filters (`android.md` lists filter chips; iOS has a filter sheet).
  - iOS has no "No data? Use USSD" row, no `BGAppRefreshTask` or push-triggered refresh, and no background `URLSession` for the ID upload.
  - Android has no SMS Retriever and no Baseline Profile. Its tokens are encrypted with an AndroidKeyStore AES-GCM key (15 Dec 2026).
  - Both apps have Delete Account (15 Dec 2026), as App Store guideline 5.1.1(v) and Act 843 require.
- **Double testing:** two unit-test suites (40 JUnit, 62 Swift Testing), two emulator/simulator runs per demo, two offline tests.
- **iOS sync is less reliable when the app is closed.** A queued op may wait until Efua next opens WERK. The app shows *Waiting to send* rather than hiding it.
- **No real iOS push or TestFlight.** Without a paid Apple account there is no `aps-environment` entitlement, so the simulator returns no APNs token and nothing is registered. Free provisioning on a physical iPhone expires after a few days, so the demo device must be re-installed before the demo. Push is demonstrated on Android only.
- **Skills don't transfer.** A Kotlin fix does not fix Swift. If the one iOS developer is unavailable, the iOS app stalls.

## 11. Constraints & follow-up

- Both apps follow the same outbox rule: local row + `OutboxOp` in one transaction/save, the op UUID (lowercased) is the idempotency key, and an op is deleted only after the server answers for it.
- A change to `openapi.yaml` that touches a mobile endpoint is checked against both apps (`contract-checker` agent) before merge.
- Keep the Android budget: report the release APK size at each demo build; a new library needs a one-line justification in the commit.
- iOS screens follow `rules/ios.md`; a screen that ports a Material pattern is a review failure.
- Gaps listed in §10 are tracked in `build-stages.md`. Where one platform has a feature the other lacks, write it down rather than letting it pass as parity.
- **Revisit** if: (a) the sync engine needs a third non-trivial change that has to be made twice (that would favour the KMP variant for the data layer only); (b) the team loses its iOS or Android owner; or (c) WERK needs a third mobile target. Ending iOS support is a scope change for `research.md`, not something this ADR decides.
