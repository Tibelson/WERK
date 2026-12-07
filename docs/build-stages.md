# WERK — Build Stages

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

## Stage 2 — Web against the mock

- `npm run api:types` generates `web/src/lib/api/schema.d.ts`; the client is
  `openapi-fetch` on top of it. No hand-written fetch types (`rules/web.md`).
- Poster dashboard under `app/(poster)`, admin under `app/admin`.
- Vitest + Testing Library for the state matrix; Playwright for one pass of
  post job → accept applicant → mark paid.

**Done when:** the Playwright flow passes against the mock, first-load JS
is under 200 KB, and `typecheck` + `lint` + `test` are green.

## Stage 3 — Backend 🟡 mostly done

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
| 3 | Offline apply → exactly one row | 🟡 **server half** passing; **Android client half** passing (Stage 5); iOS pending (Stage 6) |
| 4 | USSD screen ≤ 160 chars | ⬜ no USSD screens exist yet (Stage 7) |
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
- `REGISTER_WORKER` is rejected with `NOT_ALLOWED` until an identity use case
  for agent registration exists (Stage 7).
- Known limit: `updated_at = now()` is the transaction start time, so a
  transaction that commits after a later one can land behind a cursor already
  handed out. Rare at this scale; the fix (a commit-ordered sequence column)
  is a migration if it shows up.

### Still open in Stage 3
- **`infra/seed/`**: seed data for the demo, referenced by `rules/testing.md`.
- Cursor pagination on the list endpoints returns a single page.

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

## Stage 5 — Android 🟡 worker journey done

Primary client in `android/`. Kotlin 2.2 + Compose + Material 3, minSdk 24, target/compile 36,
AGP 8.13, Gradle wrapper 8.14.3. Room is the source of truth; a WorkManager outbox pushes to
`POST /v1/sync` and pulls `GET /v1/sync/changes` with the opaque cursor.

```bash
cd android
./gradlew assembleDebug testDebugUnitTest            # ANDROID_HOME=~/Library/Android/sdk
./gradlew installDebug                               # API defaults to http://10.0.2.2:3001
./gradlew installDebug -Pwerk.apiBaseUrl=http://10.0.2.2:4010   # prism mock instead
```

| Piece | State |
|---|---|
| Phone → OTP sign-in, `dev_code` behind a DEV banner (debug builds only) | ✅ |
| Jobs list (`fields=compact`, no images), job detail, apply | ✅ |
| My work: Applied · Upcoming · Completed tabs | ✅ |
| Agreement card: call poster, location, confirm done, paid / not paid, report | ✅ built; ⬜ not yet exercised end to end (needs a poster to accept on the emulator) |
| Offline: Room + outbox in one transaction, `Pending sync` until a server result, rejected ops keep their reason | ✅ |
| Offline banner "Last updated 10:42 · Offline", Snackbar on sync results | ✅ |
| Unit tests: sync engine (mandatory test 3 client half, lost-response replay, independent rejection, cursor paging), ViewModels, money/phone | ✅ 10 passing |
| Release APK (R8 + resource shrinking) | ✅ 1.7 MB (budget 10 MB) |
| Post a job, applicants, verification, agent mode, alerts/FCM, SMS Retriever, Baseline Profile | ⬜ not started |

**Verified on the `werk_pixel` emulator against the local backend** (2026-12-07): sign-in →
browse → airplane mode → apply (shows *Pending sync*) → `am kill` → airplane mode off →
WorkManager relaunched the process and synced → exactly one `applications` row, id = the
client UUID, channel `android`; the app then showed *Sent · waiting for the poster*.
Also checked at 200% font scale.

Notes
- The emulator run used a sync-capable backend on port 3002 because `main` lacked `/v1/sync`
  at the time. `main` now has it, so the default 3001 works.
- A *force-stop* (Settings → Force stop) parks WorkManager until the app is opened again — that
  is Android policy; the outbox survives and syncs on next launch.
- Tokens are in app-private SharedPreferences; moving them to Keystore-backed storage is open.
- `ExistingWorkPolicy.APPEND_OR_REPLACE` instead of docs' `KEEP`, so an op queued while a sync is
  running still gets its own run.
- Dependencies (each justified): OkHttp + kotlinx.serialization (no Retrofit for 6 calls), Room,
  WorkManager, Navigation-Compose, material-icons-core, desugar_jdk_libs (`java.time` on API 24).
  No Hilt (manual DI in `AppContainer`), no Coil (no images yet).

## Stage 6 — iOS

SwiftUI + SwiftData, actor-based SyncEngine, HIG patterns (not ported Material).
Xcode 26.3 and Swift 6.2.4 are already present.

## Stage 7 — USSD, SMS and the demo

Aggregator sandbox, `/ussd/callback`, SMS notifications, then `demo-check`
against the script in `architecture.md` §16.

---

## Toolchain status on this machine

| Tool | Stage needed | State |
|---|---|---|
| Node, npm, Docker, Postgres, Redis | 0–4 | ✅ ready |
| Xcode 26.3, Swift 6.2.4, iOS 26.3 simulator | 6 | ✅ ready (newest Xcode this Intel Mac on macOS 15 can run) |
| JDK 21 | 5 | ✅ ready |
| Android Studio, SDK 36, build-tools 36, `adb`, emulator (`werk_pixel`) | 5 | ✅ ready (`~/Library/Android/sdk`; add `ANDROID_HOME` to your shell) |
| Paid Apple Developer account | 6 (push, TestFlight) | ❓ unconfirmed — see `apple.md` §2 |
| USSD aggregator sandbox credentials | 7 | ❓ not yet requested |
