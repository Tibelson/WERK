---
name: demo-check
description: Use to verify the WERK end-to-end demo works before a presentation or merge to main.
---

# Demo check (docs/architecture.md §16)

Start from a clean state without wiping the shared dev database: create a fresh database (`CREATE DATABASE werk_demo`), run `npm run be:seed` against it (do not pipe its output into `head`: that kills the seed), and start a backend on a spare port pointing at it with `NODE_ENV=development` (an unset `NODE_ENV` means production, which refuses the development defaults). Then run `npx tsx scripts/demo/demo-check.ts` with `DEMO_API` and `DATABASE_URL` set; it runs every step below and prints the table.

Run each step through the API (curl/scripts in `scripts/demo/`) and mark ✅/❌:

1. Poster posts "Waiter, Sat, GHS80", 2 slots → returns short code (e.g. J4821)
2. Worker A applies via `/v1/sync` with an op id → replay the same op → still one application
3. Worker B finds the job over USSD (`1*1`, Find work → Adum) and applies with its code (`J1234*1`); the menu tree is in architecture.md §7
4. Poster accepts A and B → a third accept is rejected with `SLOTS_FULL`
5. Notifications queued: push for A, SMS for B (check the fake provider log)
6. Both confirm done. B answers "not paid" on USSD → a `not_paid` report exists in the admin queue
7. `GET /v1/sync/changes` for A shows the agreement + completion

Output a table of results. For any ❌, include the failing request/response and the module that owns the behaviour. Don't fix anything during the check.
