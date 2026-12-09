# WERK — Build Stages

**Checkpoint, 2026-12-09:** paused at the user's request. Current changes are
local and uncommitted on `codex/scheduler-auth-release`; nothing from this batch
has been pushed. Local preview is available on port 3310 with a fake-SMS backend
on 3301. Full production web build/browser validation is still pending.

Order of work, and what "done" means at each stage. Web ships first, then the
backend behind it, then the mobile clients.

Why this order: `openapi.yaml` is the contract every client codes against
(`AGENTS.md`), so it comes before any client code. Once it exists, a **prism
mock** serves it on port 4010 — which means the web app can be built and tested
end to end *before* the backend exists, and the Android and iOS apps can start
without waiting either.

---

## Stage 0 — Toolchain and services ✅ done

| Item | State |
|---|---|
| Node 22.16 / npm 10.9 | present |
| npm workspaces (`web`; `backend` added at Stage 3) | configured |
| Postgres 16 + Redis 7 via `infra/docker-compose.yml` | running, healthy |
| `prism` (mock), `redocly` (contract lint), `openapi-typescript` (type gen) | installed |
| Next 16 · React 19 · TypeScript 5.9 · Tailwind 4 · Vitest 5 · Playwright | installed |
| `.env.example`, Prettier config | committed |

```bash
npm run db:up        # postgres + redis
npm run db:psql      # psql shell
```

### Decisions taken at this stage
- **TypeScript is pinned to 5.9**, not the current 7.0. `openapi-typescript`
  peers `^5.x` and `eslint-config-next` peers `>=4.8.4 <6.1.0`; the
  intersection is 5.x. Revisit when both support a newer major.
- **eslint is pinned to 9**, not 10. `eslint-plugin-import`, `-jsx-a11y` and
  `-react` all cap at `^9`. The npm "no longer supported" warning on 9.39.5
  means no further patches, not breakage.
- **Tailwind 4** is used for styling: it emits no runtime JS, so it costs
  nothing against the web app's 200 KB first-load budget.
- **npm**, not pnpm/bun — already present, no extra tool to install.

### Accepted risk
`npm audit` reports 8 vulnerabilities (7 high, 1 moderate): `@faker-js/faker`,
`lodash` and `uuid`, all **transitive dev dependencies of
`@stoplight/prism-cli`**. The mock server runs locally, reads only our own
`openapi.yaml`, and ships nothing. No fix exists without prism changing its
dependencies, and `npm audit fix --force` would break it. Accepted for the MVP;
re-check if prism is ever used outside local development. Alternative if a clean
audit is needed: drop prism from `devDependencies` and invoke it via `npx`.

---

## Stage 1 — The contract: `openapi.yaml` ✅ done

OpenAPI 3.1, **25 paths / 27 operations**, lint-clean with zero warnings.

| Check | Result |
|---|---|
| `npm run api:lint` | valid, 0 warnings |
| Mock serves every operation | **27/27** (11 GET, 16 POST) |
| `Idempotency-Key` enforced where required | omitting it → 422 |
| 20-job compact page | 5119 B raw → **316 B gzipped** (budget 5120 B) |
| `npm run api:types` → `schema.d.ts` | 1869 lines, compiles under `--strict` |

### Decisions taken at this stage
- **`/v1` lives in the path keys, not the server URL.** Prism mounts the
  `paths` keys and ignores a server base path, so a versioned `servers` entry
  made the mock serve `/jobs` while the real backend would serve `/v1/jobs`.
  Putting the version in the paths makes mock and backend byte-identical.
- **`anyOf`, not `oneOf`, for the job list items.** `JobCompact` is a deliberate
  subset of `Job` selected by `?fields=`; the two overlap, so mutual
  exclusivity does not apply and `oneOf` was wrong.
- **No `apis:` block in `redocly.yaml`.** Declaring one makes
  openapi-typescript read that config instead of its CLI argument and demand an
  `x-openapi-ts.output` key. Both tools take the file as an argument instead.
- **`no-server-example.com` is off.** The servers block points at the prism mock
  and the local backend because no deployed host exists yet.

### Endpoints added beyond `architecture.md` §6
The original list was missing things the MVP screens need. §6 has been updated
to match (contract-first rule in `AGENTS.md`):
`POST /v1/auth/token/refresh`, `GET /v1/jobs/:id/applications` (the poster's
applicant list), `POST /v1/applications/:id/withdraw`, `GET /v1/agreements/:id`,
`GET /v1/me`, and the five `/v1/admin/*` endpoints the admin panel runs on.

### Deliberate gap
`POST /ussd/callback` and `POST /sms/inbound` are **not** in the contract. Their
payload shape is set by whichever aggregator grants sandbox access, which is
still undecided (`architecture.md` §3). Guessing it would be worse than an
explicit gap. They land in Stage 7.

```bash
npm run mock         # prism on :4010, serves /v1/*
npm run api:lint     # must stay at 0 warnings
npm run api:types    # regenerate after every contract change
```

## Stage 2 — Web against the mock ✅ done

- `npm run api:types` generates `web/src/lib/api/schema.d.ts`; the client is
  `openapi-fetch` on top of it. No hand-written fetch types (`rules/web.md`).
- Poster dashboard under `app/(poster)`, admin under `app/admin`.
- Vitest + Testing Library for the state matrix; Playwright for one pass of
  post job → accept applicant → mark paid.

**Done when:** the Playwright flow passes against the mock, first-load JS
is under 200 KB, and `typecheck` + `lint` + `test` are green.

Met on 2026-12-07: 36 Playwright tests pass on the desktop and phone projects
(`e2e/poster-flow.spec.ts`, `e2e/admin-flow.spec.ts`), 44 Vitest tests pass,
and first-load JS is 139–148 KB compressed on every route (measured over the
wire in Chromium against `next start`; heaviest is `/jobs`).

> The mock must serve **this checkout's** `openapi.yaml`. A prism started from
> an older checkout answers `PATCH /v1/me` with 405. `NEXT_PUBLIC_API_BASE_URL`
> is inlined at build time, so build against the mock you test with:
> `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4010 npm run build -w web`, then
> `npm run web:e2e` (set `E2E_API_BASE_URL` for another port).

## Stage 3 — Backend ✅ MVP scope

Modular monolith per ADR-001. Five modules, each owning its tables, behind an
Express 5 HTTP channel plus the sync channel. 37 tests pass against real PostgreSQL.

| Check | Result |
|---|---|
| `npm run be:test` | **37 passing** (real Postgres, fake providers) |
| `npm run be:boundaries` | 0 violations, 43 modules cruised |
| `typecheck` | clean |
| Server boots, `/health` | ok on :3001 |

### Decisions taken at this stage
- **Express 5, not NestJS.** `architecture.md` §3 allows either. Express for the
  same reason ADR-001 rejected microservices — lower overhead for a small team —
  and because NestJS modules would not enforce table ownership anyway; that is
  dependency-cruiser's job either way.
- **node's `scrypt`, not argon2**, for OTP hashing. argon2 is a native build
  that breaks on a teammate's machine, and a 6-digit code's real defence is the
  short expiry plus the attempt cap, not the KDF.
- **Migrations run at boot.** Removes a class of "works on my machine"; fine at
  this scale.

### Mandatory tests (`rules/testing.md`)
| # | Test | State |
|---|---|---|
| 1 | Slot limit under concurrency | ✅ passing |
| 2 | Idempotent sync | ✅ passing |
| 3 | Offline apply → exactly one row | ✅ backend passing; Android and iOS live checks recorded in Stages 5 and 6 |
| 4 | USSD screen ≤ 160 chars | ✅ screen tests passing (Stage 7) |
| 5 | Payment mismatch opens a report | ✅ passing |

Both critical guarantees were verified **by breaking them**, not just by
passing: removing `FOR UPDATE` lets 4 workers into 3 slots, and a planted
cross-module import is caught as an error by the boundary rule.

### Sync channel ✅ (`backend/src/channels/sync/`)
- **`POST /v1/sync`**: each op runs in its own transaction under its own
  idempotency key and calls the same module use case as its HTTP route.
  A replay returns the stored result; a malformed payload is rejected with
  `VALIDATION_FAILED`; a genuine fault fails the batch with 500 so the client
  keeps every op and the retry replays the ones that already committed.
  Op payload shapes are documented on `SyncOp.payload` in `openapi.yaml`.
- **`GET /v1/sync/changes`**: an opaque base64url cursor holding one keyset
  position `(updated_at, id)` per feed (jobs, applications, agreements,
  completions). Completion changes arrive as their agreement, since the
  contract nests completion inside `Agreement`. Opening or resolving a report
  bumps the completion row so "on hold" reaches the phone.
- `REGISTER_WORKER` is implemented on main (agent-only, consent required;
  see the full-MVP additions below).
- Known limit: `updated_at = now()` is the transaction start time, so a
  transaction that commits after a later one can land behind a cursor already
  handed out. Rare at this scale; the fix (a commit-ordered sequence column)
  is a migration if it shows up.

### Added for the full MVP (2026-12-07)
Contract first (`ace19f6`), then the backend:
- **Profile:** `PATCH /v1/me` (name, area, lang, categories, bio); `GET /me` now returns categories and bio.
- **Push:** `PUT`/`DELETE /v1/me/devices`; every notification also goes to registered devices. Push stays a
  fake provider until FCM/APNs credentials exist; tokens are stored and the fake records what would be sent.
- **Agent registration:** `REGISTER_WORKER` sync op and `GET /v1/agent/workers`. Agent only, consent
  required, `PHONE_TAKEN` for a number in use, audited. The account stays `pending_confirmation` until
  the worker signs in with an OTP or confirms over USSD (migration `0004`: `users.agent_id`,
  `users.confirmed_at`, `device_tokens`).
- **Agent sign-up is invite-only:** `invite_code` on `POST /v1/auth/otp/verify` with `role: agent`
  (`AGENT_INVITE_CODE`; outside production the demo code is `WERK-AGENT-DEMO`; unset in production
  closes agent sign-up). A wrong code is 403 and does not burn the OTP.
- **Notifications:** one after-commit notifier (`channels/after-commit.ts`) used by http, sync and USSD:
  accepted, rejected, marked paid, report resolved, worker registered. Previously only "accepted" sent.
- **Africa's Talking SMS** adapter: `SMS_PROVIDER=africastalking`, `AT_USERNAME` (`sandbox` = simulator),
  `AT_API_KEY`, optional `AT_SENDER_ID`. Default stays the fake.
- **Pagination:** every list returns at most 20 items and an opaque keyset `next_cursor`.
- **Seed:** `npm run be:seed` (see below).

### Agreement state filtering (2026-12-08)
- `GET /v1/me/agreements?state=upcoming|completed|all` now filters before
  pagination. Omitted state remains `all`; invalid values return 400
  `VALIDATION_FAILED`.
- Completed means both sides confirmed, matching `completion.is_complete` and
  the mobile tabs. Missing/partial confirmations are upcoming, even after the
  start time. Payment declarations and open reports do not change the grouping.
- The tasks use case reads authorised agreements through the jobs public API
  in batches of 100, then classifies them using its own completions table. It
  continues until it finds a full page plus lookahead or exhausts the list.
  Cursors retain the existing `(starts_at, id)` ordering. No migration needed.
- Regression coverage: worker/poster isolation, absent/empty/partial completion,
  completed work with an open dispute, defaults, invalid queries, empty lists,
  and multi-page results after 101 nonmatches with tied timestamps.
- Contract and architecture updated; web API types regenerated (also catching
  up previously stale generated definitions for signed files and agent invites).
- Verified on Windows against isolated PostgreSQL 16: **101 tests pass across
  11 files**, including four new regression tests. `npm run api:lint`,
  `npm run typecheck` (web + backend), `npm run be:boundaries` and
  `git diff --check` pass. New TypeScript files pass Prettier.
- Local test runner: from `backend/`, use
  `node ../node_modules/vitest/vitest.mjs run --pool=threads --maxWorkers=1`
  with `DATABASE_URL` pointing at a disposable test database. Default workers
  stalled here; the existing lockfile also omitted the Windows Rolldown native
  package, installed locally at matching version 1.3.4. No dependency or
  lockfile changes were needed.
- Scaling note: a sparse filter may scan the user's whole agreement history;
  memory is bounded, but a dedicated read model may be needed at larger scale.

### Scheduled notifications and sign-in reliability (2026-12-09)
- Durable, opt-in scheduler (`SCHEDULER_ENABLED=true`): worker reminder two hours
  before the start; completion prompts to unconfirmed participants 48 hours
  after the recorded end. Unknown durations are deliberately skipped.
- Migration `0005`: unique event keys, expiring claims for concurrent workers,
  bounded retries with backoff, stale reminder expiry, and safe delivery logs.
  Network calls happen outside transactions. Cancellation, confirmation and
  disputes are rechecked before each attempt. Nine scheduler integration tests.
- Fixed an unrecorded launch blocker: OTP request previously generated a hash
  but never called the SMS provider. It now delivers after commit, retries once,
  invalidates failed deliveries and returns `503 SMS_UNAVAILABLE`.
- Wrong-code attempts now commit rather than rolling back with the error.
  Per-phone locking enforces one-use verification and concurrent request caps.
  Resends invalidate older challenges. Nine auth integration tests cover actual
  HTTP behavior, production response shape, failures, expiry and races.
- Migration `0006`: hashed-IP request buckets and consumed refresh-token hashes.
  Refresh JWTs have unique ids; concurrent/replayed refreshes cannot reuse a token.
- Production startup rejects short/default/reused secrets and fake SMS. Tests
  still inject fake providers. Real SMS/USSD is not verified without a sandbox.
- Added a compiled backend build (`npm run be:build`, then `npm run start -w backend`)
  and repaired the migration CLI's Windows entry-point detection.
- Node minimum is now 24.18 to match installed tools; restored 61 missing native
  optional packages in the lockfile without upgrading any existing pinned version.
  Vitest uses one thread worker; Playwright startup is shell-portable.
- Added a GitHub Actions workflow for contract/type checks, lint, unit/integration
  tests, builds and mock browser flows. Workflow execution on GitHub still needs
  to be observed after the branch is pushed.
- Final checkpoint validation: **122 backend tests and 44 web unit tests pass**.
  `npm run verify`, compiled backend build, and `git diff --check` pass. A fresh
  database smoke test verifies all six migrations, health, scheduler startup,
  OTP sign-in and one-use refresh. Local web sign-in responds HTTP 200.
- Clean install passed after restoring native dependencies. The subsequent web
  production build exposed a missing Lightning CSS native dependency; its exact
  platform records were also restored and the local development page now runs.
  Production rebuild, full Playwright flows and a final clean install with the
  Lightning CSS correction remain pending at this user-requested checkpoint.
- Setup and provider-account checklist: `docs/run-and-release.md`.

### Remaining release work
- Real Africa's Talking sandbox USSD/SMS check and hosting setup (accounts unknown).
- Android Keystore-backed tokens, SMS Retriever, real FCM and performance baseline.
- iOS background/push refresh, low-data behavior, USSD fallback, upload background
  handling and UI tests; requires a Mac/Xcode runner for build verification.
- Account deletion and ID-image retention, including the retention policy for
  agreements/reports; the app must not advertise deletion before it exists.
- Push-first notification fallback/read receipts and seven-day admin escalation.
- Web automatic session refresh and deployment-specific per-browser throttling
  (server actions currently share the web server's backend IP bucket).
- Public HTTPS deployment, device smoke tests, production signing and release review.

### Seed data (`infra/seed/seed.ts`)
Every business row goes through the module use cases. Idempotent: it stops if its admin already exists
(`npm run db:reset` for a clean slate). Sign in with any number; `dev_code` comes back outside production.

| Role | Phone | Who |
|---|---|---|
| admin | +233200000001 | WERK Admin |
| poster | +233200000002 | Auntie Ama Chop Bar |
| poster | +233200000003 | Kumasi Events Co. |
| worker | +233240000001 | Kwesi Boateng: in a payment dispute (open `not_paid` report) |
| worker | +233240000002 | Esi Owusu: Ghana Card waiting for review |
| worker | +233240000003 | Yaw Mensah: one finished, paid, 5-star job |
| agent | +233270000001 | Kofi |

7 open jobs across Adum, Ayeduase, Suame and Kejetia (one requires an ID-verified worker). The demo's
own waiter job is not seeded; the poster posts it live.

```bash
npm run be:migrate      # apply migrations
npm run be:dev          # backend on :3001
npm run be:test         # 30 tests against real Postgres
npm run be:boundaries   # module boundary check
```

## Stage 4 — Web on the real backend ✅ done

`web/.env.local` points at `http://127.0.0.1:3001`. The full poster journey —
sign in, post a job, see it listed — runs against the real backend and persists
to PostgreSQL. `80.50` typed in the browser lands as `8050` integer pesewas.

### How drift was found
Rather than eyeballing the two sides, **prism ran as a validating proxy**
(`prism proxy openapi.yaml http://127.0.0.1:3001 --errors`) and every real
response was checked against the contract. 16 calls covering the whole
lifecycle: **0 violations**.

```bash
npm run mock                 # prism MOCK on 4010 (serves the contract)
npm run api:proxy            # prism PROXY on 4020 (validates the backend)
```

### Drift found and fixed
| What | Fix |
|---|---|
| Backend returned `dev_code` that the contract never declared | Declared it on the 202, marked development-only; the server omits it when `NODE_ENV=production` |
| Nobody could sign in — the sandbox sends no SMS and the web discarded the code | The code page shows it behind a development banner, double-guarded on `NODE_ENV` |
| Web sign-in created a **worker**, so the first `POST /jobs` returned 403 | The poster dashboard now signs up as `poster`; `role` is honoured on first sign-up only |
| `POST .../applications` and `.../ratings` returned **raw database rows**, sending `message: null` where the contract promises a string | Both routed through serializers; a `rating` serializer was added |
| An e2e assertion scoped to the table passed on desktop and failed on a phone | Assertions filter to what is **visible**, since both views are in the DOM |

### Web MVP (research.md §5, §10) ✅
| Piece | State |
|---|---|
| Poster: sign in, post a job, my jobs, applicants, accept / decline, agreement, confirm done, mark paid | ✅ (Stages 2 and 4) |
| Poster profile `/profile`: phone, tier, rating, jobs done; edit name and area via `PATCH /v1/me` (only changed fields sent) | ✅ |
| Rate the worker on the agreement page once both sides confirmed (`can_rate`); radio-button stars, idempotency key minted once per page render | ✅ |
| "Load more" on jobs, applicants and both admin queues, by `next_cursor`; rows de-duplicated, stops if a page adds nothing, count announced to screen readers | ✅ |
| Admin ID queue: Pending / Approved / Rejected tabs, approve, reject with a reason the person sees, ID photo only on click through the signed-URL endpoint | ✅ (image route from Stage 3 `d0fc992`) |
| Admin report queue: Open / Resolved tabs, resolve with a written decision | ✅ |
| Admins land on `/admin/verifications` after sign-in (from `user.role` in the verify response; the server still checks the role on every admin call) | ✅ |

**Verified against the real backend** (`e2e/admin-live.spec.ts`, desktop and phone):
a worker submits an ID and reports a no-show on a real agreement; a fresh
sign-up is promoted with `UPDATE users SET role = 'admin'`; that admin signs in
through the UI, approves the ID (worker's tier becomes `id_verified`, an
`audit_log` row exists) and resolves the report (`has_open_report` goes false).

`e2e/web-live.spec.ts` covers the rest against a backend with `PATCH /v1/me`
and real pagination (verified at Stage 3 commit `11b7b3c`): a poster's profile
edit persists, and the Approved tab shows 20 server-rendered rows and the next
20 on "Load more". Against `d0fc992` it also opens a submitted ID photo: nothing loads
until the click, the signed link answers 200 with `Cache-Control: no-store`, and
the image decodes. 8/8 live tests pass on desktop and phone.

```bash
npm run be:dev                                                     # backend on :3001
cd web && NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3001 npx next dev -p 3000
LIVE_APP_URL=http://localhost:3000 npx playwright test e2e/admin-live.spec.ts e2e/web-live.spec.ts
```

Found on the way:
| What | Fix |
|---|---|
| After the last decision, the refreshed queue replaced the row with "Nothing waiting" and the admin never saw the confirmation | The list stays mounted and owns its empty state; decided rows keep their outcome until the next visit |
| Under `next dev`, pages opened as `127.0.0.1` never hydrate (dev assets are refused to that origin), so every form posted natively | Live tests use `localhost` |
| The phone project's job-list check looked for a table row, which is hidden on a phone | It takes whichever of row or card is visible |
| `GET /v1/admin/verifications/{id}/image` was in the contract but not in the backend, and `POST /v1/verifications` took `image_key` instead of the multipart upload | Requested in `docs/requests.md`; built at Stage 3 `d0fc992`; the live specs now submit a real JPEG as multipart |

## Stage 5 — Android ✅ MVP scope (worker, poster, agent)

Primary client in `android/`. Kotlin 2.2 + Compose + Material 3, minSdk 24, target/compile 36,
AGP 8.13, Gradle wrapper 8.14.3. Room is the source of truth; a WorkManager outbox pushes to
`POST /v1/sync` and pulls `GET /v1/sync/changes` with the opaque cursor. The bottom navigation
follows the role chosen at sign-up: worker *Jobs · My work · Profile*, poster *My jobs ·
Agreements · Profile*, agent *Workers · Profile*.

```bash
cd android
./gradlew assembleDebug testDebugUnitTest            # ANDROID_HOME=~/Library/Android/sdk
./gradlew installDebug                               # API defaults to http://10.0.2.2:3001
./gradlew installDebug -Pwerk.apiBaseUrl=http://10.0.2.2:4010   # prism mock instead
./gradlew installDebug -Pwerk.fakePushToken=true     # fake push token to exercise /v1/me/devices
```

| Piece | State |
|---|---|
| Phone → OTP sign-in, `dev_code` behind a DEV banner (debug only); role picked at first sign-up | ✅ |
| Jobs list (`fields=compact`, no images), job detail, apply | ✅ |
| My work: Applied · Upcoming · Completed; agreement card: call, location, confirm done, paid / not paid, report | ✅ exercised end to end |
| Rating 1–5 + comment through the `RATE` op, shown only when `can_rate`; `ALREADY_RATED` clears quietly | ✅ |
| Profile: view + edit (`PATCH /v1/me` with only the changed fields), cached in Room (`me` table) | ✅ |
| ID verification: Ghana Card / voter / passport, consent checkbox, camera (`TakePicture` + FileProvider, no CAMERA permission) or photo picker, JPEG stepped down to ≤ 150 KB, tier badge from `GET /v1/me` | ✅ |
| Poster: post a job (4-step wizard, draft saved after every step), My jobs, applicants, accept / reject online with one `Idempotency-Key` per action reused on retry, `SLOTS_FULL` explained | ✅ |
| Poster agreement actions: confirm done, mark paid, rate, report | ✅ |
| Agent: register a worker offline (`REGISTER_WORKER`; name, phone, area, 1–5 categories, consent), list from `GET /v1/agent/workers` with pending/active, "N registrations waiting to sync", `PHONE_TAKEN` / `CONSENT_REQUIRED` / `NOT_ALLOWED` on the row | ✅ |
| Push: `PUT /v1/me/devices` after sign-in and on start, `DELETE` before sign-out; FCM behind `PushTokenProvider`, no-op without `google-services.json` | ✅ (no Firebase SDK) |
| Offline: Room + outbox in one transaction, `Pending sync` until a server result, rejected ops keep their reason; Room migrations 1→4, never destructive | ✅ |
| Unit tests: sync engine, `REGISTER_WORKER` op (payload, PHONE_TAKEN, consent, lost-response replay, phone leaves the outbox), every ViewModel, JPEG budget, money parse, device registrar, cursor paging, agent invite code | ✅ 40 passing |
| Pagination: jobs (up to 3 pages), applicants and agent workers follow `next_cursor` (20 a page) | ✅ |
| Release APK (R8 + resource shrinking) | ✅ 1.98 MB (budget 10 MB) |
| Agent sign-up asks for the invite code (`invite_code`); a wrong code keeps the same OTP for a retry | ✅ checked against f7bc574 |
| SMS Retriever, Baseline Profile, Keystore-backed tokens, real FCM | ⬜ open |

**Verified on the `werk_pixel` emulator** (2026-12-07):
- *Against `main`'s backend on :3001:* worker applies → poster accepts (curl) → worker confirms
  done → poster confirms and marks paid → worker "I was paid" → report → rate 4★ (row in
  `ratings`). Poster signs up in the app → posts a job in the wizard (GHS 120.50 stored as
  `12050`) → two workers apply → accept one, reject one (places left 2 → 1) → poster confirms,
  marks paid → worker confirms → poster rates 5★. Release build: sign-in, and a job draft that
  survives a force-stop.
- *Against the backend branch with the new endpoints* (`claude/pensive-chandrasekhar-9b750c`
  at d0fc992, run on :3005 with its own `werk_android` database, because `main` did not have
  them yet): agent registers a worker **in airplane mode** → app killed → network back → the
  user exists with `created_via = agent` and the row shows *Waiting for the worker to confirm*;
  a second registration with a taken number shows *that number already has a WERK account*.
  Profile edit (area, category, bio) round-trips. ID verification: a 4000×2600 photo was sent
  as 68 KB, stored with a 64-char hash and an image key, and the badge became *ID submitted*.
  The fake push token was registered on sign-in and removed on sign-out. Jobs a poster created
  elsewhere appear in *My jobs* because synced jobs carry `poster.id`.

Notes
- Those backend endpoints and multipart verification are now on main; the
  branch-specific limitations from the original emulator run no longer apply.
- *My jobs* is the `jobs` rows whose `posterId` is the user: set from `poster.id` on a synced or
  detail job, and locally right after posting.
- Posting, accept and reject are online only (they are not sync ops); the post draft keeps the
  form offline. Agent registration keeps only the masked phone in Room; the full number is in
  the outbox payload until the server answers, then the op is deleted.
- A *force-stop* (Settings → Force stop) parks WorkManager until the app is opened again — that
  is Android policy; the outbox survives and syncs on next launch.
- Tokens are in app-private SharedPreferences; moving them to Keystore-backed storage is open.
- `ExistingWorkPolicy.APPEND_OR_REPLACE` instead of docs' `KEEP`, so an op queued while a sync is
  running still gets its own run.
- Dependencies (each justified): OkHttp + kotlinx.serialization (no Retrofit), Room,
  WorkManager, Navigation-Compose, material-icons-core, desugar_jdk_libs (`java.time` on API 24).
  No Hilt (manual DI in `AppContainer`), no Coil (no images in lists), no Firebase, no CameraX
  (the system camera app and photo picker do the capture), platform `ExifInterface`.

## Stage 6 — iOS ✅ MVP scope (worker + poster)

SwiftUI + SwiftData + `@Observable`, iOS 17 minimum, Swift 6 language mode with
complete concurrency checking. Simulator only (no paid Apple Developer account).
The project is generated by **XcodeGen** from `ios/project.yml`; the generated
`ios/Werk.xcodeproj` is committed too, so it opens and builds without XcodeGen.
Regenerate with `cd ios && xcodegen` after adding or moving files.

| Check | Result |
|---|---|
| `xcodebuild test` on iPhone 17 (iOS 26.3) | **62 passing** (Swift Testing, 12 suites) |
| Live run against the backend with the sync channel | sign-in → browse → offline apply → reconnect: **one** server application (`channel: ios`, id = op UUID, one `sync_ops` row) → poster accepts → agreement pulled → Confirm Job Done synced |
| Live poster run (real backend :3001) | new number signs in as "Get help" → posts a job (GHS 95.50 / shift) → a worker applies → "1 applicant waiting" + New applicant alert → swipe Accept (one `ACCEPT` row in `sync_ops` under the app's key, one agreement) → Confirm Job Done → Rate the Worker (4★, `RATE` op) → Mark as paid; job shows Filled |
| Live worker run (real backend :3001) | Filter sheet (Adum, from GHS 60) narrows the list; Alerts shows You got the job / Poster confirmed / Marked as paid and opens the agreement; Rate the Poster (5★) |
| ID upload against the backend at `claude/pensive-chandrasekhar-9b750c` (d0fc992) | consent → Ghana Card → 7 MB photo sent as 142 KB multipart → 202, `verifications` row with hashed number + image, tier `id_submitted`; no raw ID number or phone in the server log |
| Against the backend at `claude/pensive-chandrasekhar-9b750c` (11b7b3c, :3004, seeded) | seeded worker Yaw shows name, area, kinds of work and bio from `GET /v1/me`; an area edit is saved through `PATCH /v1/me` (checked in Postgres, then restored); no `PUT /v1/me/devices` without an APNs token, as designed |
| Against prism (current contract, :4011) | `PATCH /v1/me` (edit name + categories) and multipart `POST /v1/verifications` both pass prism's request validation; a 6016×6016, 7 MB photo leaves the phone as a 142 KB JPEG; tier shows "ID under review" |

### What is built (`ios/Werk/`)
- **Sign-in**: phone → OTP (`/v1/auth/otp/request` + `/verify`), `.oneTimeCode`
  autofill, `dev_code` shown behind a yellow "Development build" banner in DEBUG
  builds only. Tokens in the Keychain; single-flight refresh on 401.
- **Jobs**: large title, `.searchable`, pull to refresh, "Offline · updated 10:42"
  banner. **Job detail** with Apply, the job code with a Copy button, verified badge.
- **My Work**: segmented Applied / Upcoming / Completed. **Agreement detail**:
  terms, Call, Directions (Apple Maps URL), progress, Confirm Job Done
  (`.confirmationDialog`), payment declarations, Report a Problem (sheet, and a
  swipe action on the list). **Profile**: sync status, pending count, Sync now, Sign out.
- **Offline**: every write inserts the local row + an `OutboxOp` (client UUID,
  lowercase, which is also the application/report id) in one save. `SyncEngine`
  is an actor with its own `ModelContext`; it pushes `POST /v1/sync` in batches of
  50, deletes an op only when the response carries a result for it, keeps every op
  on a transport failure or 5xx, then pulls `GET /v1/sync/changes` with the opaque
  cursor until `has_more` is false. Triggers: foreground, `NWPathMonitor` coming
  back, pull-to-refresh, after each write, and every 15 s while ops are pending
  (iOS does not promise background time). Screens show "Waiting to send" until
  the server answers, and the reason when it rejects (`JOB_FILLED` → "This job was
  filled before your application reached us.").
- **Roles**: sign-in asks "Find work / Get help" (sent as `role` on verify; only
  a new number takes it). Workers get Jobs · My Work · Alerts · Profile;
  posters get My Jobs · Alerts · Profile (hires live under each job).
- **Profile** (`Features/Profile/`): name, masked phone, tier badge (Phone
  verified / ID under review / Verified, icon + words), area, kinds of work,
  bio, jobs completed, rating — from `GET /v1/me`, stored as a `UserProfile`
  row so it shows offline. **Edit** sheet sends only changed fields to
  `PATCH /v1/me` (`ProfileEditModel`; clearing the bio sends `null`;
  categories capped at 5; workers only for categories/bio). Online only.
- **ID verification** (`VerificationView`): consent first (what it's for, who
  sees the photo, hashed number, deletable), then type + number + photo
  (PhotosPicker; the camera when the device has one). `ImageCompressor`
  shrinks to ≤ 1280 px and lowers quality until ≤ 150 KB; re-encoding also
  drops EXIF/GPS. Multipart built by hand (`Multipart`). The ID number is
  never stored on the phone and is cleared after sending.
- **Ratings**: once both confirmed and `can_rate`, the agreement offers Rate
  the Worker/Poster → 1–5 stars (44 pt each, VoiceOver adjustable) + comment
  ≤ 500 → `RATE` sync op, so it works offline. `myRatingStars` is kept on the
  phone (the server's `can_rate` doesn't drop after rating, see requests.md);
  `ALREADY_RATED` counts as rated, any other refusal frees the button.
- **Alerts tab**: derived in `SyncEngine` from what the pull brings, no new
  endpoint. Worker: accepted, not selected, the poster confirmed, marked
  paid. Poster: new applicant, the worker confirmed, payment received.
  Deterministic ids (`accepted:<application>`), so re-pulling adds nothing.
  Unread badge on the tab; opening the target marks it read; Mark All Read.
- **Poster side**: My Jobs (jobs from `GET /v1/jobs`, which returns a poster's
  own, marked `posterId`; "N applicants waiting"), toolbar **+** → Post a Job
  (Form: What · Where · When & Pay · Workers · Review). The form edits a
  `JobDraft` row saved on every change; Post needs a connection (the contract
  has no offline op for it) and an offline failure says the draft is kept.
  Job detail lists applicants from `GET /v1/jobs/{id}/applications` (cached
  as `Applicant` rows; name, tier, rating, jobs done, message — never a
  phone), swipe Accept / Decline or tap for a dialog. Accept sends an
  `Idempotency-Key` that is reused when a lost response is retried and
  dropped after an answer. Hired workers open the shared agreement screen
  (confirm done, mark paid, rate, report).
- **Paging**: lists follow the opaque `next_cursor` (`APIClient.allPages`,
  capped at 10 pages; 3 for a filtered search) for a poster's jobs and a
  job's applicants. Tested with two pages.
- **Filter sheet** on Jobs: category, area, minimum pay (whole cedis →
  `min_pay_pesewas`). The same `JobsFilter` builds the query for
  `GET /v1/jobs` (results merged into SwiftData) and filters the local list,
  so it works offline too.
- **Push**: `PushRegistrar` registers the APNs token with
  `PUT /v1/me/devices` after sign-in and on launch, and `DELETE`s it before
  sign-out (best effort; the token is forgotten either way). The token comes
  from a `PushTokenProvider`: the app uses `APNsTokenProvider` (provisional
  authorisation, no prompt); tests use a fake. With no paid Apple account
  there is no `aps-environment` entitlement, so on the simulator iOS returns
  no token and nothing is registered — the designed path, seen live.
- API base URL: build setting `WERK_API_BASE_URL` (default `http://127.0.0.1:3001`),
  overridden per run by the `WERK_API_BASE_URL` environment variable
  (`SIMCTL_CHILD_WERK_API_BASE_URL=… xcrun simctl launch …`).

### Look and feel (from `docs/themes.png`)
Dark-first, "simple · modern · bold": ink background `#060708`, charcoal
surfaces, white type, one copper accent `#D5854D` (also the asset-catalog
`AccentColor`). Large titles in SF Pro Expanded heavy, through
`UIFontMetrics`, so they still follow Dynamic Type. Copper text on ink is about
7:1 contrast; white on copper is only 2.9:1, so copper buttons carry ink text.
The W mark is the app icon and the sign-in hero; "WERK" and "WORK · EARN ·
GROW" are real text, never pixels (accessibility-check skill). Tokens live in
`ios/Werk/Core/DesignSystem/Theme.swift`.

### Launch animation (`ios/Werk/Features/Launch/LaunchView.swift`)
On a cold launch the brand lockup builds and collapses before handing over to
the app (about 2 s; a tap skips it): the W mark (already on the system launch
screen at the same size and place) → a vertical bar grows beside it → WERK
slides out from behind the bar while the column widens, keeping the lockup
centred → WORK · EARN · GROW slides out beneath → short hold → everything
retreats into the bar in reverse order → the mark scales away → the app fades
in. Critically damped springs, no bounce. Reduce Motion shows the finished
lockup with no movement, then cross-fades.

### Mandatory test 3 (offline apply), client half
- Unit: `SyncEngineTests` covers offline → reconnect (one local row, the same op id
  in both pushes), a lost response retried with the same key, 5xx keeping ops, an
  unanswered op staying queued, and `JOB_FILLED` rejection.
- Live: backend stopped → Apply shows "Waiting to send" → backend restarted → the
  app's retry sends it → exactly one `applications` row, whose id is the op UUID.

### Found while testing live
| Found | Fix |
|---|---|
| A refused token (another backend with a different `JWT_SECRET` took the port) signed the app out **and wiped the unsent outbox op** | A refused session now keeps local rows and the outbox; only an explicit Sign Out wipes them, or signing in as a *different* user |
| Two `.confirmationDialog`s stacked on one `Form` never appeared on iOS 26 | Each dialog is attached to the button that opens it (iOS 26 anchors dialogs to their source) |
| Op ids: Swift `uuidString` is uppercase, Postgres returns lowercase, so a pulled row would not match its local twin | Every id is lowercased before it is stored or sent (tested) |
| An alert row did not navigate: the link's value was an `AnyHashable`, which matches no typed `navigationDestination`; a tap gesture added to mark it read also swallowed the tap | Concrete route types (`AgreementRoute`, `JobRoute`); read is marked when the destination appears |
| A compact job row from `GET /v1/jobs` wiped the description sync had stored | Compact rows only update the fields they carry (tested) |
| Sign-out dialog stopped appearing once Profile gained two sheets | Dialog attached to the Sign Out section |
| At the largest accessibility size the alert title wrapped a few letters per line beside the "New" capsule | Rows stack vertically at accessibility sizes (`AnyLayout`) |

### Backend integration status
Everything iOS asked for in `docs/requests.md` (multipart verifications,
`categories`/`bio` on `GET /v1/me`, `poster.id` on pulled jobs, `can_rate`
after rating) plus `PATCH /v1/me` and `/v1/me/devices` is merged into main.

### Not built yet
`BGAppRefreshTask`/push-triggered refresh, Low Data Mode page size, USSD
"No data?" row, Delete Account, XCUITest, a background `URLSession` for the
ID upload, real APNs (needs a paid account). Agent mode is Android-only by
design (`apple.md` §4).

```bash
cd ios && xcodebuild -project Werk.xcodeproj -scheme Werk \
  -destination 'platform=iOS Simulator,name=iPhone 17' test
```

## Stage 7 — USSD, SMS and the demo 🟡 USSD + SMS done

### USSD ✅ (`backend/src/channels/ussd/`)
`POST /v1/ussd/callback?key=…` in Africa's Talking's format. Menu tree in `architecture.md` §7:
find work (by area, or type a job code), apply, my applications, confirm done + paid/not paid, report a
problem, my account (agent-registration consent, add name). Every flow is ≤ 5 screens; apply by code
is 3.

| Check | Result |
|---|---|
| Mandatory test 4: every screen ≤ 160 chars | ✅ 33 screens rendered with worst-case data |
| Scripted flows against Postgres (`__tests__/flows.test.ts`) | ✅ 10, including demo step 5 (USSD "not paid" → admin report) |
| Aggregator retry of the same press applies once | ✅ |
| Tried in the Africa's Talking simulator | ⬜ needs a sandbox account (below) |

Decisions: no Redis session store (the `text` path is the session); a first-time dialer's account is
made on their first apply and the name is asked later, because a 3-screen sign-up first breaks the
5-screen limit. Both recorded in `architecture.md` §7 and `rules/ussd-sms.md`.

### To try it in the Africa's Talking simulator
1. Create a sandbox app at africastalking.com and a USSD channel (sandbox service code).
2. Expose the backend (`ngrok http 3001`) and set the callback to
   `https://<ngrok>/v1/ussd/callback?key=<USSD_CALLBACK_KEY>`.
3. For real sandbox SMS: `SMS_PROVIDER=africastalking AT_USERNAME=sandbox AT_API_KEY=<key>`.
4. Dial from the simulator with a `+233` number.

### Demo check ✅ (2026-12-07, merged `main`)
`scripts/demo/demo-check.ts` runs `architecture.md` §16 through the API against a freshly seeded
database. All 7 steps pass: post (2 slots) → offline apply + replay (one row) → USSD apply → accept two,
third `SLOTS_FULL` → push to the Android worker and SMS to the USSD worker → both confirm, USSD "not
paid" after the poster marked paid → `not_paid` report in the admin queue → the change feed carries the
agreement and its completion. The phone apps themselves were checked by their own sessions on the
emulator and simulator, not by this script.

---

## Original Mac toolchain status (historical)

The rows below describe the original Mac session, not the current Windows
checkout. Current Windows validation uses PostgreSQL 16 and a task-local Node
24.18 runtime. No Android SDK or Xcode runner has been verified here.

| Tool | Stage needed | State |
|---|---|---|
| Node, npm, Docker, Postgres, Redis | 0–4 | ✅ ready |
| Xcode 26.3, Swift 6.2.4, iOS 26.3 + 18.5 simulators, XcodeGen | 6 | ✅ ready (newest Xcode this Intel Mac on macOS 15 can run) |
| JDK 21 | 5 | ✅ ready |
| Android Studio, SDK 36, build-tools 36, `adb`, emulator (`werk_pixel`) | 5 | ✅ ready (`~/Library/Android/sdk`; add `ANDROID_HOME` to your shell) |
| Paid Apple Developer account | 6 (push, TestFlight) | ❓ unconfirmed — see `apple.md` §2 |
| USSD aggregator sandbox credentials | 7 | ❓ not yet requested |
