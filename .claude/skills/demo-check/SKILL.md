---
name: demo-check
description: Use to verify the WERK end-to-end demo works before a presentation or merge to main.
---

# Demo check (docs/architecture.md §16)

Start from a clean state: `docker compose -f infra/docker-compose.yml down -v && up -d`, run migrations + seed, start the backend.

Run each step through the API (curl/scripts in `scripts/demo/`) and mark ✅/❌:

1. Poster posts "Waiter, Sat, GHS80", 2 slots → returns short code (e.g. J4821)
2. Worker A applies via `/v1/sync` with an op id → replay the same op → still one application
3. Worker B applies through the USSD callback with `text` = `1*1*1*1*1`
4. Poster accepts A and B → a third accept is rejected with `SLOTS_FULL`
5. Notifications queued: push for A, SMS for B (check the fake provider log)
6. Both confirm done. B answers "not paid" on USSD → a `not_paid` report exists in the admin queue
7. `GET /v1/sync/changes` for A shows the agreement + completion

Output a table of results. For any ❌, include the failing request/response and the module that owns the behaviour. Don't fix anything during the check.
