---
name: write-tests
description: Use when adding tests to any part of WERK - backend, Android, iOS or web - or when deciding what level a test belongs at.
---

# Write tests

Read `.claude/rules/testing.md` first. The five tests listed there are **non-negotiable and must always pass**; everything below is how to add to them.

## The five that must never break
1. **Slot limit** — accept N+1 applicants concurrently on an N-slot job → exactly N accepted.
2. **Idempotent sync** — same op twice → one row, identical responses.
3. **Offline apply** — apply offline → reconnect → exactly one server application.
4. **USSD length** — every screen ≤ 160 chars.
5. **Payment mismatch** — poster says paid + worker says not paid → a `not_paid` report exists.

If a change could affect one of these, run it before you finish rather than after review.

## Which level
| Test it as | When |
|---|---|
| Unit (use case, fake repo) | A business rule or branch |
| Integration (real Postgres) | Anything with a transaction, lock or constraint — a mocked DB cannot prove the slot check |
| Contract | Request/response shape against `openapi.yaml` |
| Client unit (ViewModel / view model) | State transitions: loading → data → offline → error |
| End-to-end | Only the demo path in `docs/architecture.md` §16 |

Concurrency and idempotency bugs don't show up in unit tests. Put those at the integration level with a real database.

## Per platform
- **Backend:** `__tests__/` next to the module. Use seed data from `infra/seed/` — don't invent fixtures for the core cases. Fakes from `shared/providers/fakes`; never a real SMS, push or ID call.
- **Android:** ViewModel + repository tests with a fake API; Room DAO tests instrumented. Offline test = airplane mode → act → **force-kill the app** → reconnect → assert exactly one server row. The force-kill matters; it's what proves the outbox survived.
- **iOS:** view model and SyncEngine tests with a mock `URLProtocol`; SwiftData in-memory container. Offline test with Network Link Conditioner at 100% loss, then restore.
- **Web:** component tests for the state matrix; one end-to-end post-job → accept → mark paid.

## Writing a good test here
- Assert the **count**, not just success. "An application exists" passes when two were created; "exactly one application exists" is the test that catches the real bug.
- Test the rejection path too: a rejected op must not fail the rest of its batch.
- Name the test after the rule, not the function: `rejects the N+1th applicant when slots are full`.
- A new behaviour ships with a test (`AGENTS.md`, definition of done). A bug fix ships with the test that would have caught it.

## Don't
- Don't test framework behaviour (that Compose recomposes, that Postgres commits).
- Don't assert on log text as a proxy for behaviour.
- Don't weaken one of the five tests to make a change pass. If one genuinely no longer applies, that's a design conversation, not a test edit.
