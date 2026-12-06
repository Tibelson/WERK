---
paths:
  - "backend/src/channels/sync/**"
  - "backend/src/shared/idempotency/**"
  - "android/**/sync/**"
  - "ios/**/Sync/**"
---
# Offline sync rules

- Clients generate a **UUID per operation**. This UUID is the idempotency key and, for applications and reports, also the row id.
- Server: look up `sync_ops` by key first. If found, return the stored result unchanged.
- Process each op independently. One rejected op must not fail the batch.
- Per-op result: `{ id, status: "ok" | "rejected", reason?, entity? }`.
- Conflict policy is server-wins (architecture.md §8.1): job filled → reject the application with reason `JOB_FILLED`. Completions merge. Reports are always accepted.
- `GET /v1/sync/changes?since=` returns changed rows using an opaque cursor (not a client timestamp).
- Clients show `Pending` state until the server result arrives, and never delete an outbox op without a result.
