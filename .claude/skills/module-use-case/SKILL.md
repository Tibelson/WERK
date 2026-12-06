---
name: module-use-case
description: Use when adding or changing business logic inside a WERK backend module (identity, jobs, tasks, payments, notifications). The step between a migration and an endpoint.
---

# Module use case

Read `.claude/rules/backend-modules.md` first. A use case is where business rules live. Channels (http, ussd, sync) only call it.

## Pick the owning module
Decide by **which tables the rule reads and writes**, then put it there:

| Module | Owns |
|---|---|
| identity | users, worker_profiles, poster_profiles, verifications |
| jobs | jobs, applications, agreements |
| tasks | completions, reports |
| payments | payment fields/events |
| notifications | ratings, notification_log |

If a rule seems to need two modules' tables, it belongs in **one** of them and calls the other's exported function. Needing to write another module's tables means the boundary is wrong — stop and reconsider before writing code.

## Steps
1. `use-cases/<verb-noun>.ts`, one exported function. Name it after the business action (`acceptApplicant`, `confirmReceived`), not the HTTP verb.
2. **Validate at the boundary with zod.** The use case trusts nothing from a channel.
3. **SQL only in `repo.ts`.** A use case calls repo functions; it never writes SQL itself.
4. Throw typed domain errors — `SlotsFull`, `NotAllowed`, `NotFound` — never strings. Channels map them to status codes.
5. Export it from `modules/<name>/index.ts` only if another module or a channel needs it. Keep the public surface small.
6. Never call SMS, push or ID providers inside a transaction. Queue a background job instead — see the `notification-event` skill.

## Transactions
Anything that must not race takes one transaction. The reference case:

```ts
// jobs/use-cases/accept-applicant.ts
await tx(async (t) => {
  const job = await repo.lockJob(t, jobId);        // SELECT ... FOR UPDATE
  const accepted = await repo.countAccepted(t, jobId);
  if (accepted >= job.slots) throw new SlotsFull();
  await repo.markAccepted(t, applicationId);
  await repo.createAgreement(t, snapshotOf(job));  // freeze pay/time/location
});
```

The agreement is a **snapshot**. Copy pay, time and location into it — never join back to the job for agreed terms, because the job can be edited afterwards.

## Before you finish
- Money is integer pesewas, `bigint`, named `*_pesewas`.
- Every write reachable from `/v1/sync` or a retry takes an idempotency key.
- Run the `module-boundary-check` skill.
- Add a test for the rule, plus a concurrency test if it guards a limit.
