# AGENTS.md — WERK (cross-tool instructions)

Read by any AI coding tool (Claude Code, Codex, Cursor, …). Claude-specific notes are in `CLAUDE.md`.

## What WERK is
A short-term work marketplace for Ghana. Posters (businesses/individuals) post jobs, and workers find and apply for them. It works on the **Android and iOS apps, the web, USSD/SMS and offline**. Scope: `docs/research.md`. Design: `docs/architecture.md`. Backend style: `docs/adr/adr-001-backend-architecture.md`.

## Repo map
| Path | What | Stack |
|---|---|---|
| `backend/src/modules/` | 5 business modules (identity, jobs, tasks, payments, notifications) | Node + TypeScript |
| `backend/src/channels/` | Adapters: http, ussd, sms, sync. **No business rules here.** | Node + TypeScript |
| `backend/src/shared/` | auth, logging, idempotency, db client | |
| `backend/migrations/` | SQL migrations (PostgreSQL) | |
| `openapi.yaml` | **The API contract.** All clients code against this. | OpenAPI 3.1 |
| `web/` | Poster dashboard + admin (PWA) | Next.js |
| `android/` | Worker/poster/agent app | Kotlin + Compose |
| `ios/` | Worker/poster app | SwiftUI |
| `docs/` | Research, architecture, platform guides, ADRs | |

## Non-negotiable rules
1. **Money is integer pesewas** (`pay_amount_pesewas`). Never floats. Display as `GHS 80.00`.
2. **A module only touches its own tables.** Other modules call its exported functions in `modules/<name>/index.ts`.
3. **Business rules live in modules, never in channels.** USSD, http and sync must call the same use case.
4. **Every write that can come from offline sync or a retry takes an idempotency key** and is recorded in `sync_ops`.
5. **Accepting an applicant uses one DB transaction with a slot check.** Never accept more workers than `slots`.
6. **WERK does not move money.** It records "marked paid" and "received" only (see research.md §8).
7. **No real Ghana Card/NIA calls.** Use the `IdentityVerifier` interface with the mock.
8. **Never log phone numbers, ID numbers or OTP codes in plain text.** Mask them (`+23324****321`).
9. **USSD screens must fit in 160 characters.** Number every option. Every flow is ≤ 5 screens.
10. Out-of-scope features (chat, escrow, live GPS, AI matching) are **not built**. Add them to the parking lot in research.md instead.

## Contract-first
`openapi.yaml` and `backend/migrations/` are the shared foundation. Change them **before** the code that depends on them, and keep `docs/architecture.md` §4 and §6 in sync.

## Lanes
A session may be limited to one area with `WERK_LANE` (see `docs/lanes.md`). Inside a lane, don't edit files outside it. Record what you need in `docs/requests.md` instead.

## Commands
```bash
docker compose -f infra/docker-compose.yml up -d     # postgres + redis
cd backend && npm test                                # unit + integration
cd backend && npm run lint:boundaries                 # module boundary check
npx @stoplight/prism-cli mock openapi.yaml -p 4010    # mock API for clients
cd web && npm run dev
```

## Definition of done (any task)
- Tests pass, and a new behaviour has a test
- No unrelated changes mixed in
- If the API changed, `openapi.yaml` changed first
