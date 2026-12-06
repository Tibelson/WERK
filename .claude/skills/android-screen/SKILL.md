---
name: android-screen
description: Use when adding or changing a screen in the WERK Android app (Compose, Material 3, ViewModel + Room). Covers state, offline banner, accessibility and the size budget.
---

# Android screen

Read `.claude/rules/android.md` and `docs/android.md` §3 first. Screen list is in §3.

## Order of work
1. **State before UI.** Define the screen's state as one sealed/data class in the feature package:
   ```kotlin
   data class JobsUiState(
       val jobs: List<JobRow> = emptyList(),
       val isOffline: Boolean = false,
       val lastUpdated: Instant? = null,
       val isLoading: Boolean = false,
       val error: String? = null,
   )
   ```
2. **ViewModel** exposes `StateFlow<JobsUiState>` only. No Compose imports, no `Context`, no Room types leaking out.
3. **Read from Room, never from Retrofit.** The repository returns a `Flow` off the DAO; the network only writes into Room. A screen that shows server data without a Room entity is a bug.
4. **Compose** is a pure function of state. Hoist all state; the composable takes `state` + lambdas (`onApply: (String) -> Unit`).
5. **Writes** go through the repository (Room + `OutboxOp` in one `withTransaction`) — see the `offline-operation` skill.

## Material 3 conventions
- `TopAppBar`, `NavigationBar`, `FilterChip`, `ExtendedFloatingActionButton` for "Post a job".
- Multi-step forms handle the system back gesture with `BackHandler` and save a draft after every step.
- `Snackbar` for sync results ("Application sent ✓"), never a blocking dialog.
- Dynamic color is allowed, but the fixed brand palette stays as the fallback.

## Required on every screen
- Offline banner when `isOffline`: `"Last updated 10:42 · Offline"`.
- Empty state, loading state and error state — all three, not just the happy path.
- Touch targets ≥ 48dp, font scaling to 200%, `contentDescription` on every icon.
- All strings in `strings.xml`. No hardcoded text in composables (Twi/Ga/Ewe come later).
- Money via the shared formatter: integer pesewas → `GHS 80.00`. Never format inline.

## Budget check before you finish
- No image loading in list rows.
- No new dependency without a one-line justification in the commit.
- `@Preview` for each state so the screen is reviewable without a device.

## Test
ViewModel test with a fake repository covering loading → data → offline → error. Compose UI test for the primary action. See the `write-tests` skill.
