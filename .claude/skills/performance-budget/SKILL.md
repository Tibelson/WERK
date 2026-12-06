---
name: performance-budget
description: Use when adding a dependency, an API response field, an image or a new screen - and before any release or demo build. Enforces WERK's size, speed and data budgets.
---

# Performance and data budget

WERK's users buy data in small bundles and run budget Android phones. **Data costs them money.** These are hard budgets from `docs/android.md` §2, not aspirations.

| Budget | Limit |
|---|---|
| Android APK/AAB download | **< 10 MB** |
| Cold start, low-end device | **< 3 s** |
| Job list API page (20 jobs, gzipped) | **< 5 KB** |
| USSD screen | ≤ 160 chars |
| Worker: no account → applied | < 2 min, ≤ 5 USSD screens |
| Poster: post a job | < 90 s |

## Adding a dependency
Needs a one-line justification in the commit. Before adding one, check the platform already doesn't do it — `URLSession` over a networking library on iOS, the stdlib over a date library. On Android, check the AAB delta; a library that costs 1 MB for one helper function is not worth 10% of the budget.

## API responses
- Return **compact fields** for lists. The job list row needs title, pay, area, date, verified flag and short code — not the full job, not the poster's profile, not nested objects.
- Paginate server-side with the same page size the clients use.
- gzip on. Measure the gzipped size of a realistic 20-job page, not one job.
- A new field in a list response spends part of the 5 KB. Put it on the detail endpoint instead unless a list row renders it.

## Images
- **No images in list rows**, on any platform.
- Avatars load on detail screens only, and only when not on a metered network or data saver.
- ID photos: compress to ~150 KB JPEG before upload; upload on a background session so it survives suspension.
- Admin ID images load behind a click, never eagerly in a queue list.

## Respect the user's connection
- Android: `isActiveNetworkMetered` + the in-app data-saver toggle → skip images, smaller sync page.
- iOS: `NWPathMonitor` `isExpensive` / `isConstrained` (Low Data Mode) → same.
- Never auto-download anything large without asking.

## Android specifics
R8 + resource shrinking on release. Add a **Baseline Profile** for startup. Test on a low-RAM emulator profile throttled to EDGE/3G — not just a fast desktop emulator.

## Before a release or demo
Check the AAB size, cold start on the slowest real device available, and the gzipped job-list page. If a budget is blown, say so and fix it rather than shipping and noting it later.
