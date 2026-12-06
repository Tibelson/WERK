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

## Stage 1 — The contract: `openapi.yaml`

The foundation. Nothing client-side can be typed until this exists.

- OpenAPI 3.1 covering the endpoints in `architecture.md` §6.
- Money as integer pesewas (`pay_amount_pesewas`), never a float.
- `Idempotency-Key` header on every write reachable from offline sync.
- `fields=compact` variant for list rows (~200 bytes per job), cursor pagination at 20.
- Error shape with the typed domain reasons (`JOB_FILLED`, `SLOTS_FULL`, `NOT_ALLOWED`).

**Done when:** `npm run api:lint` passes and `npm run mock` serves every path.

## Stage 2 — Web against the mock

- `npm run api:types` generates `web/src/lib/api/schema.d.ts`; the client is
  `openapi-fetch` on top of it. No hand-written fetch types (`rules/web.md`).
- Poster dashboard under `app/(poster)`, admin under `app/admin`.
- Vitest + Testing Library for the state matrix; Playwright for one pass of
  post job → accept applicant → mark paid.

**Done when:** the Playwright flow passes against the mock, first-load JS
is under 200 KB, and `typecheck` + `lint` + `test` are green.

## Stage 3 — Backend

Modular monolith per ADR-001: five modules, each owning its tables.
Express or NestJS — still open (`architecture.md` §3 allows either); decide at
the start of this stage and record it if the reasoning is non-obvious.

- Migrations in `backend/migrations/` (append-only, numbered).
- The five mandatory tests from `rules/testing.md`, especially the concurrent
  slot check against a real Postgres.
- `npm run lint:boundaries` (dependency-cruiser) wired into CI.

**Done when:** those five tests pass and the boundary lint is clean.

## Stage 4 — Web on the real backend

Point `NEXT_PUBLIC_API_BASE_URL` at port 3001 and run the `contract-checker`
subagent. Any drift between client, backend and `openapi.yaml` is a bug in
whichever one disagrees with the contract.

## Stage 5 — Android

Primary client. Kotlin + Compose, Room as source of truth, WorkManager outbox.
Codes against the mock at `http://10.0.2.2:4010` until endpoints are live.
**Needs the Android SDK installed — `adb` is currently missing on this machine.**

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
| Xcode 26.3, Swift 6.2.4 | 6 | ✅ ready |
| JDK 21 | 5 | ✅ ready |
| **Android SDK / `adb`** | 5 | ❌ **missing** — install Android Studio |
| Paid Apple Developer account | 6 (push, TestFlight) | ❓ unconfirmed — see `apple.md` §2 |
| USSD aggregator sandbox credentials | 7 | ❓ not yet requested |
