---
paths:
  - "android/**"
---
# Android rules (full guide: docs/android.md)

- Kotlin + Jetpack Compose + Material 3. minSdk 24.
- Room is the source of truth for UI. Screens observe `StateFlow<UiState>` from ViewModels.
- Writes go through the Repository → Room + `OutboxOp` in one transaction → `SyncWorker.enqueue()`.
- WorkManager with a `CONNECTED` constraint for sync.
- Budget: AAB < 10 MB. Add no new library without a one-line justification in the PR/commit.
- No READ_SMS or CALL_PHONE permissions. Use the SMS Retriever API and `ACTION_DIAL` for USSD.
- No images in list rows. Respect the data-saver toggle and metered networks.
- Touch targets ≥ 48dp. All strings in `strings.xml` (ready for Twi/Ga/Ewe later).
- Code against the mock API at `http://10.0.2.2:4010` until the real backend endpoint exists.
