---
name: observability
description: Use when adding logging, error handling, metrics or audit entries to WERK - and whenever an admin or agent action needs a record of who did what.
---

# Observability and audit

ADR-001 accepts a single-process deployment, so **logs and the audit trail are the main way to understand a failure.** Treat them as a feature, not debugging leftovers.

## Structured logs
- JSON, one object per event. Never `console.log` a bare string in backend code.
- Every request gets a **request id**, generated at the channel edge and attached to every log line for that request. Clients may send one; generate it if absent.
- For a sync batch, log the request id **and** the per-op idempotency key, so a single op is traceable through a batch.
- Include: event name, request id, user id, module, outcome, duration. Enough to answer "what happened to this user's application?"

## Never log
Phone numbers, ID numbers, OTP codes, tokens, or ID image contents. Mask phones as `+23324****321`. This applies to error objects and stack traces — a provider error may contain the phone number it was called with, so mask before logging, not after.

## Errors
- Typed domain errors (`SlotsFull`, `NotAllowed`) are **expected outcomes**: log at info/warn, map to a 4xx. They are not alerts.
- Unexpected exceptions log at error with the request id and return a generic message to the client. Never leak a stack trace or SQL to a client.
- An error path that swallows an exception silently is a bug. Log it or rethrow it.

## Audit log
Separate from application logs, and **append-only**. Required for every action where someone needs to answer "who decided this?":
- admin verifying or rejecting an ID
- admin resolving a report or dispute
- agent registering a worker (record the agent's id and the consent flag)
- any change to a user's role or verification tier

Each entry: actor id, actor role, action, target id, timestamp, and the reason where one was given. Admin and agent actions arriving through `/v1/sync` are audited the same way as http ones.

## Metrics worth having for the demo
Applications created, acceptances, slot-full rejections, sync batch size and failures, notification send failures, USSD sessions. These map directly onto the success metrics in `docs/research.md` §9.

## Before you finish
- No PII in any new log line.
- New admin/agent action → an audit entry, covered by a test.
- A provider failure is visible in the logs without a debugger attached.
