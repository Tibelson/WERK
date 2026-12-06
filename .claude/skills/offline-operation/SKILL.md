---
name: offline-operation
description: Use when a WERK user action must work offline (apply, confirm done, mark paid, report, rate, agent registration) on Android, iOS or web.
---

# Offline-capable operation

Read `.claude/rules/sync-offline.md` first.

## Server
1. Add the op type to the `/v1/sync` handler's op registry (`channels/sync/ops.ts`). Map it to the **same module use case** the http route uses.
2. Define the rejection reasons (e.g. `JOB_FILLED`, `NOT_ALLOWED`) and add them to `openapi.yaml` through a request if needed.
3. Test: duplicate key → same result, one row. Rejected op doesn't break other ops in the batch.

## Android
1. Room: write the local entity with `PENDING_SYNC` status **and** an `OutboxOp` in one `withTransaction`.
2. `SyncWorker` maps the result: `ok` → update the entity from the server, `rejected` → set status + reason, then show a Snackbar.
3. Test: airplane mode → action → kill app → reconnect → exactly one server row.

## iOS
1. SwiftData: insert the local model + `OutboxOp` and save.
2. `SyncEngine` handles the result. The UI shows `Pending` / `Failed: reason`.
3. Test with Network Link Conditioner 100% loss → restore.

## Web
IndexedDB outbox + replay on `online` event (poster drafts only).

## UX copy
Pending: "Waiting for network, we'll send it automatically."
Rejected (job filled): "This job was filled before your application reached us."
