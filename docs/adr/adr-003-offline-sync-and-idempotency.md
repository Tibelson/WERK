# ADR-003: Offline Sync and Idempotency

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | Client outbox of UUID-keyed ops, pushed in batches to `POST /v1/sync` and recorded once each in `sync_ops`; changes pulled from `GET /v1/sync/changes` with an opaque keyset cursor; the server wins every conflict. |
| **Related docs** | `architecture.md` §8, `android.md` §4, `apple.md` §5, `.claude/rules/sync-offline.md`, `openapi.yaml` (`/v1/sync`, `SyncOp`), `build-stages.md` Stage 3, ADR-001 (one transaction for slot checks), ADR-002 (tokens a queued op is sent with) |
| **References** | Richardson, C. *Microservices Patterns*, ch. 3 (transactional outbox, idempotent consumer); Shapiro, M. et al. *Conflict-free Replicated Data Types*, SSS 2011; IETF draft `draft-ietf-httpapi-idempotency-key-header` |

---

## 1. Context

`research.md` §3 describes Ama, who "buys data bundles in small amounts" and is often indoors or in a market with no signal, and an agent who registers workers while offline. `research.md` §9 sets the bar: "an offline-created application syncs correctly after reconnect (0 duplicates)". This ADR records how a write made without a network reaches the server exactly once, and how the phone learns what changed while it was away. Implementation: `backend/src/channels/sync/` (`ops.ts`, `changes.ts`, `routes.ts`), `backend/src/platform/idempotency.ts`, Android `core/sync/` and iOS `Core/Sync/` + `Core/Persistence/Outbox.swift`.

## 2. Architectural drivers

1. **No duplicate writes.** A lost response, a retry, or a phone that sends the same op twice must never create a second application, report, rating or payment declaration.
2. **Two workers must never be accepted into the same slot** (ADR-001 §2.1), however late an offline application arrives.
3. **The user keeps working with no network.** Apply, confirm, report, rate and agent registration are recorded on the phone and shown as Pending.
4. **Every channel shows the same state** (ADR-001 §2.5): an op from sync runs the same use case as its HTTP route and its USSD screen.
5. **Small payloads.** A reconnect after a day offline must not re-download everything.
6. **Nothing is lost silently.** An op leaves the phone only when the server has given a final answer for it.
7. **A student team ships it in a semester** on PostgreSQL and the stock mobile persistence layers (Room, SwiftData).

## 3. Option A: Outbox + batch sync with per-op idempotency, server wins (selected)

```mermaid
sequenceDiagram
  participant UI as App UI
  participant L as Local DB (Room / SwiftData)
  participant API as POST /v1/sync
  participant DB as PostgreSQL
  UI->>L: write row as Pending + outbox op {id: UUID, type, payload}
  Note over L: offline: op waits; WorkManager / NWPathMonitor retries
  L->>API: {ops: [≤ 50]} with the same UUIDs on every retry
  loop each op, in request order, own transaction
    API->>DB: SELECT sync_ops WHERE key = op.id
    alt stored
      DB-->>API: stored status + result (replay)
    else new
      API->>DB: same use case as HTTP route (e.g. applyToJob)
      API->>DB: INSERT sync_ops (key, status, reason, result jsonb)
    end
  end
  API-->>L: {results: [{id, status: ok|rejected, reason?, entity?}]}
  L->>UI: replace Pending with server entity, or show reason; delete op
  L->>DB: GET /v1/sync/changes?since=cursor (repeat while has_more)
```

**Push.** The client generates a UUID per op; it is the idempotency key and, for `APPLY`, `REPORT` and `REGISTER_WORKER`, also the id of the row it creates, so the local row keeps its identity on the server. The server accepts up to 50 ops of type `APPLY`, `COMPLETE`, `PAID`, `REPORT`, `RATE`, `REGISTER_WORKER`. Each op runs **in its own transaction** through `runOnce`: look up `sync_ops`; if absent, run the module use case, then insert the key and outcome **in the same transaction**, so a crash between "did the work" and "recorded the key" cannot happen. A domain error (`JOB_FILLED`, `ALREADY_APPLIED`, `NOT_ALLOWED`...) is stored as a rejection, so a replay gets the same answer. A malformed payload returns `rejected: VALIDATION_FAILED` without being stored. A genuine fault (database down) fails the whole batch with 500; the client keeps every op, and the retry replays from `sync_ops` the ones that had already committed. Notifications go out after commit and are keyed in `notification_log`, so a replay does not send a second SMS.

The HTTP write routes use the same mechanism with an `Idempotency-Key` header, and USSD derives its key from `(sessionId, path)`.

**Pull.** `GET /v1/sync/changes?since=` returns jobs, applications and agreements changed for this user. The cursor is opaque base64url JSON holding one `(updated_at, id)` keyset position per feed (jobs, applications, agreements, completions), so a burst of job changes never hides an agreement change. Completion changes are delivered as their agreement, because the contract nests completion inside `Agreement`. Default 100 rows per feed (maximum 200); the client repeats while `has_more`. The cursor never contains a client clock, since skew on a cheap phone would drop rows.

**Conflict rules (server wins).** An application for a job that filled meanwhile is rejected `JOB_FILLED`, and the phone shows "Job filled before you applied". Completion confirmations merge: each side fills its own column. A report from a party to the agreement is always accepted.

**Clients.** Android: `OutboxOp` in Room, `SyncWorker` on WorkManager with a network constraint and exponential backoff from 10 s, plus a 15-minute periodic pull. iOS: an actor `SyncEngine` with its own `ModelContext`, kicked on foreground, on `NWPathMonitor` regaining a path, after each local write, on pull-to-refresh and every 15 s while ops are still pending, with a 50-page safety cap on pulls. There is no `BGAppRefreshTask` or silent-push trigger yet, although `apple.md` §5 lists both.

### Walkthrough: Ama applies from the market with no signal
1. She taps Apply on J4821. Room stores the application as Pending and an `APPLY` op with UUID `u1`, in one local transaction.
2. Two hours later she reconnects. WorkManager pushes `{ops: [u1]}`. The server runs `applyToJob` under key `u1`, commits the application (id `u1`) and the `sync_ops` row together.
3. The response is lost when her signal drops again. `u1` stays in the outbox.
4. Next attempt: the server finds `u1` in `sync_ops` and returns the stored result. Still one application.
5. Had the poster filled the job meanwhile, step 2 would have stored `rejected: JOB_FILLED`, and step 4 would return the same rejection.
6. The pull brings back the updated job (`slots_remaining`) and, later, the agreement once the poster accepts.

## 4. Option B: Direct REST calls only, with client retry (no offline queue)

Each action calls its REST route immediately (`POST /v1/jobs/{id}/applications`, with an `Idempotency-Key`). If the call fails, the app shows an error and retries in memory for as long as the screen is open. No local queue; lists are re-fetched on open.

### Walkthrough: same scenario
In step 1 the request fails at once; Ama sees "No connection, try again". If she retries on reconnect, the idempotency key still prevents a duplicate, provided the app kept the key; if the app was killed, a new tap is a new key and only `UNIQUE(job_id, worker_id)` stops a second row. Nothing she did offline survives unless she redoes it. The agent cannot register workers in a village with no signal at all.

**Cost:** simplest client, but drivers 3 and 6 fail: the offline promise in `research.md` §5 and §9 becomes "retry when you have signal".

## 5. Option C: Bidirectional replication / CRDTs (a sync framework)

A replication layer (e.g. a CouchDB/PouchDB-style document store, a commercial mobile sync service, or CRDT documents) keeps a local replica of each user's data and merges changes in both directions automatically. Writes are local; the framework ships and merges them.

```mermaid
flowchart LR
  P1[Phone replica] <--> R[Replication service] <--> P2[Other phone replica]
  R <--> S[(Server replica)]
  S -. rules run after merge .-> V[Validation / compensation]
```

### Walkthrough: same scenario
Ama's application is written to her replica and merged when she reconnects; no outbox code. But "apply" is not a mergeable value: if the job filled, the merged state now contains an application the slot rule forbids, so the server must detect it after the fact and write a compensating rejection, which then replicates back. Two workers accepted into the last slot from two offline devices both merge cleanly, which is exactly what driver 2 forbids.

**Cost:** the business rules in the modules (slot check, party checks, payment-role checks) would sit outside the write path; the framework adds a dependency on every client (against the Android size budget, `android.md` §2) and a second datastore or service.

## 6. Comparison

| Design consideration | A: Outbox + batch sync | B: Direct REST only | C: Replication / CRDT |
|---|---|---|---|
| Works with no network | Yes, writes queue | No | Yes |
| Duplicate prevention | Per-op key in `sync_ops` + DB constraints | Key only while the app keeps it | Framework-level; business duplicates still need rules |
| Slot rule (driver 2) | Same transactional use case | Same | Checked after merge; compensation needed |
| Same use case on every channel | Yes | Yes | No: writes bypass module use cases |
| Conflict policy | Server wins, explicit reasons | Not needed (online only) | Automatic merge; domain conflicts left over |
| Payload after a day offline | Changed rows only, per-feed cursor | Full re-fetch | Changed documents |
| Client complexity | Medium (outbox, result handling) | Low | Low code, heavy dependency |
| Server complexity | `sync_ops` + one sync channel | None extra | Replication service + second store |
| Fits the size budget and team | Yes | Yes | Poor |

## 7. Decision

WERK uses **Option A**: a client outbox of UUID-keyed ops, pushed to `POST /v1/sync` in batches of up to 50, each op run in its own transaction through the same module use case as its HTTP route and recorded once in `sync_ops`; a pull through `GET /v1/sync/changes` with an opaque per-feed keyset cursor; and a server-wins conflict policy (`JOB_FILLED`, merged completions, reports always accepted).

## 8. Rationale

- **Driver 1:** the key and the work commit together, and a replay returns the stored outcome, including stored rejections. The database's `UNIQUE(job_id, worker_id)` is the last line behind it.
- **Driver 2:** a queued application reaches the same `applyToJob` and acceptance stays the single transactional slot check of ADR-001; Option C would let the rule be violated and repaired later.
- **Drivers 3 and 6:** the outbox survives process death, and ops are removed only on a named result. Option B fails both.
- **Driver 4:** `ops.ts` only parses, checks the caller is a party and shapes the result; the rule lives in the module.
- **Driver 5:** keyset cursors per feed return only changed rows.
- **Driver 7:** plain Room/SwiftData tables and one PostgreSQL table; no new service or SDK.

## 9. Consequences

**Positive**
- "0 duplicates after reconnect" is enforced by the server, not by client discipline.
- A rejected offline op gets a stable, explainable reason.
- One op failing never undoes another op in the batch.
- HTTP, USSD and sync share one idempotency mechanism.

**Negative**
- **`sync_ops` grows forever.** Every write leaves a row with its result; there is no retention job yet.
- **A replay is the same object by value, not by bytes.** The result is stored as `jsonb`, which does not keep key order, so a replay can return keys in a different order. The first response is normalised through JSON so Dates match; clients must compare by value (the idempotency test and `scripts/demo/demo-check.ts` do).
- **Cursor gap under concurrency.** `updated_at = now()` is the transaction **start** time, so a transaction that commits after a later one can land behind a cursor already handed out, and that change is never pulled (`build-stages.md` Stage 3). Rare at this scale; the fix is a commit-ordered sequence column.
- **Server wins means offline work can be undone.** Ama sees "Job filled" after believing she applied.
- **Partial writes before a domain error commit.** `runOnce` catches the domain error and records it in the same transaction, so a use case that writes and then throws a domain error keeps its first write. Use cases must check before they write.
- **The lookup is by key only.** `sync_ops` is not scoped by user, so a key is trusted to be unguessable (random UUIDs).
- iOS cannot guarantee background execution; a queued op may wait until the app is opened (`apple.md` §5).

## 10. Constraints & follow-up

- Every write reachable from sync or a retry goes through `runOnce` with a client-supplied key (`AGENTS.md` rule 4).
- Clients reuse the op UUID on every retry and delete an op only when a result names it.
- New op types must call the existing module use case; no business rule in `channels/sync/`.
- Every synced table keeps `updated_at` plus an `(updated_at, id)` index, and changing a row must bump `updated_at` (opening a report bumps the completion row so "on hold" reaches the phone).
- Follow-up: a retention policy for `sync_ops`; a commit-ordered change sequence if missed rows are observed; scope the `sync_ops` lookup to `(key, user_id)`; a savepoint in `runOnce` so a rejected op leaves no partial write.
- **Revisit this decision** if users need to edit the same record from several devices offline (true multi-writer data), or if `sync_ops` size or replay latency becomes a measured problem.
