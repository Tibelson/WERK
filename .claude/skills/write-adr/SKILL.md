---
name: write-adr
description: Use when making a significant WERK technical decision that future readers will question - auth, sync, payments, hosting, a new dependency or a change to module boundaries.
---

# Write an ADR

ADRs live in `docs/adr/`, numbered `adr-NNN-short-title.md`. `adr-001-backend-architecture.md` is the model to follow — match its shape.

## When an ADR is warranted
Write one when the decision is **hard to reverse** or when a reader would otherwise ask "why is it like this?":
- authentication and token lifetime (`adr-002-authentication.md`)
- offline sync and idempotency (`adr-003-offline-sync-and-idempotency.md`)
- payment integration beyond records (`adr-004-payments-record-only.md`)
- hosting/deployment, a schema-wide change, splitting a module out

Don't write one for a library choice that's trivially swappable or anything already settled in `docs/research.md`.

## Structure
1. **Header table** — Status (Proposed / Accepted / Superseded), Decision in one line, related docs, references.
2. **Architectural drivers** — the numbered requirements that actually constrain the choice. For WERK these usually include: no double assignment, no contradictory payment record, provider failure must not block core writes, every channel shows the same state, and a student team must ship it in a semester.
3. **Options** — at least two, each described fairly with a walkthrough of the same concrete scenario. Include a mermaid diagram where it clarifies the flow.
4. **Comparison table** — one row per design consideration.
5. **Decision** + **Rationale**.
6. **Consequences** — positive *and* negative. An ADR with no downsides isn't finished.
7. **Constraints & follow-up** — what must be enforced for the decision to hold, and what would make you revisit it.

## Rules
- Argue from the drivers in §2. "It's modern" or "it scales" is not a rationale.
- Describe the rejected option accurately enough that choosing it would have been possible.
- State the cost you accepted. ADR-001 accepts a single point of failure and names it.
- Never silently contradict an accepted ADR. Supersede it: set the old one to `Superseded by ADR-NNN` and explain what changed.
- Scope first: if the decision implies building something `docs/research.md` lists as out of scope, that's a scope change and needs raising, not an ADR.

## After writing
Update `docs/architecture.md` if the decision changes the design, and link the ADR from any doc whose behaviour it governs.
