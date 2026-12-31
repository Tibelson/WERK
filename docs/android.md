# WERK — Android Build

> Android is the **primary** app. Most of WERK's smartphone users will be on budget Android devices with limited storage, RAM and data. Every decision here favours **small, fast and offline-first**.

---

## 1. Stack

| Concern | Choice |
|---|---|
| Language | Kotlin |
| UI | Jetpack Compose + **Material 3** |
| Min SDK | 24 (Android 7.0) to cover older phones; target the latest SDK |
| Architecture | MVVM + unidirectional data flow (ViewModel → `StateFlow<UiState>`) |
| DI | Hilt (or manual DI if the team prefers fewer dependencies) |
| Local DB | **Room** (source of truth for UI) |
| Networking | Retrofit + OkHttp (+ kotlinx.serialization), gzip, HTTP cache |
| Background sync | **WorkManager** with a `NetworkType.CONNECTED` constraint |
| Images | Coil, with small thumbnails only |
| Secure storage | EncryptedSharedPreferences / DataStore + Keystore for tokens |
| Push | Firebase Cloud Messaging |
| Maps | **No embedded map in MVP.** Show area + landmark and an "Open in Maps" intent. Saves size and data. |

## 2. Size & performance budgets

- APK/AAB download: **< 10 MB** (use R8, resource shrinking, no unnecessary libraries)
- Cold start on a low-end device: **< 3 s**
- Job list API page: **< 5 KB** gzipped (20 jobs, compact fields)
- No images in the job list. Avatars load only on detail screens and only on Wi-Fi or when "data saver" is off.
- Add a **Baseline Profile** for faster startup.

## 3. Screens (Material 3, bottom navigation)

```
Bottom nav: [Jobs] [My work] [Alerts] [Profile]

Onboarding
  - Language (English now; designed for Twi/Ga/Ewe later)
  - Phone → OTP (SMS Retriever API autofills the code)
  - Role: I want work / I need help / Agent (agent requires invite code)
  - Area + categories

Jobs (worker)
  - Filter chips: category, area, date, pay
  - List rows: title · pay (GHS80/shift) · area · date · "Verified" badge
  - "Last updated 10:42 · Offline" banner when offline
  - Job detail → Apply (works offline → "Pending sync")

My work
  - Tabs: Applied · Upcoming · Completed
  - Upcoming card: agreement terms, "Call poster", "Directions", "Confirm done", "Report problem"

Post a job (poster)
  - 4-step form: What → Where → When & pay → Review
  - Draft saved locally after every step

Applicants (poster)
  - List with rating, jobs completed, verified badge → Accept/Reject

Profile
  - Verification status → "Verify my ID" (camera capture, compressed)
  - Data saver toggle, language, delete account

Agent mode
  - "Register a worker" form (fully offline)
  - Queue screen: "12 registrations waiting to sync"
```

### Android-specific UI conventions
- Material 3 components: `TopAppBar`, `WerkNavBar` (the floating pill bar), `FilterChip`, `ExtendedFloatingActionButton` for "Post a job"
- Use the **system back gesture** properly (Compose `BackHandler` for multi-step forms)
- Use `Snackbar` for sync results ("Application sent ✓")
- Dynamic color is fine but **keep a fixed brand palette as fallback** for older devices
- Touch targets ≥ 48dp. Support font scaling up to 200%.

## 4. Offline-first implementation

```
UI  ←  ViewModel  ←  Repository  ←  Room (source of truth)
                          │
                          ├── RemoteDataSource (Retrofit)
                          └── OutboxDao  →  SyncWorker (WorkManager)
```

**Room entities:** `JobEntity`, `ApplicationEntity`, `AgreementEntity`, `OutboxOp(id UUID, type, payloadJson, createdAt, attempts, status)`, `SyncMeta(cursor)`

**Write flow (apply to a job):**
```kotlin
suspend fun apply(jobId: String) {
    val opId = UUID.randomUUID().toString()
    db.withTransaction {
        applicationDao.insert(ApplicationEntity(id = opId, jobId = jobId, status = "PENDING_SYNC"))
        outboxDao.insert(OutboxOp(id = opId, type = "APPLY", payloadJson = """{"jobId":"$jobId"}"""))
    }
    SyncWorker.enqueue(context) // unique work, KEEP policy
}
```

**SyncWorker:**
- `OneTimeWorkRequest` with `Constraints(requiredNetworkType = CONNECTED)` and exponential backoff
- Also a `PeriodicWorkRequest` (15 min minimum) to pull changes
- Sends the outbox in batches to `POST /v1/sync` with each op's UUID as the idempotency key
- Applies results, then calls `GET /v1/sync/changes?since=cursor`

**Network awareness:** observe `ConnectivityManager.NetworkCallback` to show the offline banner. Respect `isActiveNetworkMetered` + the user's data-saver toggle (skip image loads, reduce the sync page size).

## 5. USSD & SMS bridges inside the app

- **"No data? Use USSD"** button on the offline screen → `Intent(ACTION_DIAL, Uri.parse("tel:" + Uri.encode("*XXX#")))` (opens the dialer and doesn't place the call automatically, so no CALL_PHONE permission is needed)
- **SMS Retriever API** for OTP autofill without the READ_SMS permission
- Job detail shows the **short code** (J4821) so users can switch between the app and USSD

## 6. Agent mode specifics

- Unlocked by an agent invite code verified online once, then cached
- Registration form works 100% offline. ID photo captured with CameraX and compressed to ~150 KB JPEG.
- Each record has a consent checkbox + the agent's ID
- Sync creates the user server-side, and the server sends a confirmation SMS to the worker

## 7. Permissions (keep minimal)

| Permission | Why | When requested |
|---|---|---|
| INTERNET, ACCESS_NETWORK_STATE | API + offline banner | Install |
| POST_NOTIFICATIONS (Android 13+) | Push alerts | After the first application, with an explanation |
| CAMERA | ID photo, agent capture | When tapping "Verify my ID" |
| ACCESS_COARSE_LOCATION | Optional "near me" | Only if the user taps "Use my location" |

No READ_SMS and no CALL_PHONE.

## 8. Project structure

```
android/app/src/main/java/com/werk/
  core/        network/, database/, sync/, auth/, ui/theme/
  feature/
    onboarding/
    jobs/        JobsScreen.kt, JobDetailScreen.kt, JobsViewModel.kt
    mywork/
    post/        PostJobWizard.kt
    applicants/
    profile/
    agent/
  MainActivity.kt
  WerkApp.kt   (Hilt, WorkManager init)
```

## 9. Testing

- Unit: ViewModels + Repository with a fake API
- Room DAO tests (instrumented)
- **Offline test:** airplane mode → apply ×1 → force-kill app → reconnect → expect exactly one server application
- Emulator profile: low-RAM device, network throttled to EDGE/3G
- Compose UI tests for the apply and confirm-completion flows

## 10. Build & release (course)

- Debug builds over USB for the demo
- Generate a signed AAB/APK for submission
- Firebase project for FCM (free)
- Optional: Google Play internal testing track
