# ADR-005: Backend Implementation Language

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | One language (Node.js + TypeScript) for the whole backend. No Rust or C++ components in the MVP. |
| **Related docs** | `adr-001-backend-architecture.md` (modular monolith), `architecture.md` §1 (constraints) and §3 (stack), `android.md` §2 (size budget), `research.md` §5 (scope) |
| **Supersedes / superseded by** | — |
| **References** | Amdahl's law — speeding up a component that accounts for a small share of total time bounds the achievable gain by that share. |

---

## 1. Context

A proposal was raised to implement the "heavy lifting" — network handling and identity verification — in a low-level language (Rust or C++), on the grounds that WERK is tightly constrained.

The premise is correct: WERK **is** tightly constrained. This ADR exists because the constraints are frequently misread, and the question will come up again. It records which constraints actually bind, and what evidence would justify revisiting the answer.

## 2. Architectural drivers

The constraints in `architecture.md` §1 and `android.md` §2, restated as requirements this decision must satisfy:

1. **The Android app must download in under 10 MB.** Users have low-end phones with little storage, and the download itself costs them data.
2. **A job-list page must stay under 5 KB gzipped for 20 jobs.** Data is bought in small bundles and is expensive relative to income.
3. **Backend hot paths are dominated by waiting**, not computing — PostgreSQL round trips and row locks, and the SMS/push aggregators.
4. **Identity verification in the MVP is a human decision.** Real NIA calls are mocked behind `IdentityVerifier` (`AGENTS.md` rule 7, `architecture.md` §9).
5. **Assignment and payment records must stay consistent** across app, web, USSD and offline sync, in one transaction (ADR-001 §2.1–2.2).
6. **One implementation of each business rule, shared by every channel** (`AGENTS.md` rule 3; ADR-001's DRY principle).
7. **A small student team must build, test and demo this in one semester** (ADR-001 §2.6).

Note what is *absent*: no driver requires high CPU throughput, low-latency computation, deterministic memory use, or hardware access. Those are the requirements that justify Rust or C++.

## 3. Where request time actually goes

The core of the argument, for the most concurrency-sensitive path in the product — a poster accepting an applicant for a 3-slot job.

```mermaid
flowchart LR
  C[Client] -->|TLS + HTTP| E[Channel edge<br/>parse · validate]
  E --> U[Use case<br/>business rules]
  U --> T[(Postgres transaction)]
  T --> L[SELECT ... FOR UPDATE<br/>lock the job row]
  L --> K[count accepted<br/>vs slots]
  K --> M[mark accepted<br/>+ create agreement]
  M --> Q[enqueue notification]
  Q --> R[Response]

  style U fill:#fff3cd,stroke:#d39e00
  style T fill:#d1ecf1,stroke:#0c5460
  style L fill:#d1ecf1,stroke:#0c5460
  style K fill:#d1ecf1,stroke:#0c5460
  style M fill:#d1ecf1,stroke:#0c5460
```

Indicative shares of wall-clock time on a managed free-tier host (orders of magnitude, to be replaced by real measurement — see §9):

| Stage | Share | Already native? |
|---|---|---|
| TLS handshake / record crypto | ~1 ms | **Yes** — OpenSSL (C) |
| HTTP parse + JSON decode + zod validation | ~0.1–0.5 ms | Partly |
| **4 Postgres round trips in the transaction** | **~10–40 ms** | **Yes** — Postgres (C) |
| **Row lock wait under contention** | **0 to several hundred ms** | **Yes** — Postgres (C) |
| Enqueue background notification job | ~1 ms | Partly |

Application-level compute — the only part a language change touches — is on the order of **1–3% of the request**. Driver 3 is therefore the decisive one: by Amdahl's law, making that portion infinitely fast yields at most a 1–3% improvement, while the lock wait in the middle is unaffected because it is a database behaviour, not a computation.

The same holds for the second-hottest path, `/v1/sync`: a batch's cost is one `sync_ops` lookup plus the owning use case per op, each a database round trip.

## 4. Option A: Single language — Node.js + TypeScript (selected)

The whole backend stays TypeScript, as `architecture.md` §3 specifies. Performance work is architectural: indexes, payload shape, pagination, lock scope, pooling, caching.

**Walkthrough — 20 workers apply for a 3-slot weekend waiter job; the poster accepts 3:**
1. Each application is one insert guarded by `UNIQUE(job_id, worker_id)`.
2. Each acceptance runs the ADR-001 transaction: lock the job row, count accepted against `slots`, mark accepted, snapshot the agreement.
3. The 4th acceptance attempt fails the slot check and returns `SlotsFull`. Correctness comes from the **row lock**, not from the language.
4. Notifications are enqueued after commit and retried by a background job.

**Walkthrough — an admin verifies an ID:** the admin opens the queue, the image loads on demand from object storage, the admin clicks approve, the tier moves 1 → 2, and an audit entry is written. The expensive part is a human reading a photo.

## 5. Option B: Polyglot backend — Rust or C++ for network and verification

A Rust or C++ component owns request handling and the verification path, called from (or replacing) the TypeScript service across an FFI or local network boundary.

**Walkthrough — the same 3-slot job:** identical, with one difference. The slot check still has to be one serialisable database transaction, so the native component must either hold the Postgres connection and transaction itself — reimplementing the repo layer and its typed domain errors in a second language — or call back into TypeScript, in which case it has added a boundary without removing a round trip. The lock wait is unchanged.

**Walkthrough — ID verification:** unchanged. There is no computation to accelerate (driver 4). A native component would wrap an admin's click.

**Honest assessment of the cost:**
- Business rules now exist in two languages, or straddle a boundary — against drivers 5 and 6, and against ADR-001's rule that a module owns its rules and its tables.
- A second toolchain, build, test setup and CI path, with a bus factor of one (driver 7).
- Transaction and error semantics must be reproduced exactly across the boundary, which is where consistency bugs would appear.
- If any native code reaches the clients via NDK/JNI or an XCFramework, it ships a compiled binary per ABI — directly against driver 1.

**When this option would be right:** a CPU-bound hot path large enough that Amdahl's law leaves real headroom — bulk media transcoding, cryptographic work at volume, or on-device inference. None exists in WERK's MVP scope.

## 6. Option C: Targeted native module, only where measured

Stay on TypeScript, and if profiling later identifies a genuinely CPU-bound hot spot, replace **that one function** with a native module behind an existing interface (the `IdentityVerifier` pattern) while business rules stay in TypeScript.

This is the escape hatch, not a plan. It is listed so the decision is reversible in the narrow way that would actually be justified, and it is what §9 points to.

## 7. Comparison

| Design consideration | A: Single language | B: Polyglot (Rust/C++) | C: Measured native module |
|---|---|---|---|
| Addresses a binding driver | — (none require it) | No | Only if measurement finds one |
| Achievable latency gain (driver 3) | baseline | ~1–3% of request | Bounded by the measured hot spot |
| Android size budget (driver 1) | Unaffected | Worse if it reaches clients | Unaffected server-side |
| Business rules in one place (drivers 5–6) | Yes | **No** | Yes |
| Transactional slot check | One transaction, one runtime | Must be reproduced across a boundary | Unaffected |
| Toolchains to maintain | 1 | 2 | 1 + 1 narrow |
| Bus factor | Whole team | One person | Contained |
| Semester feasibility (driver 7) | Good | **Poor** | Good |
| Reversibility | — | Hard | Easy |

## 8. Decision

**The backend is written entirely in Node.js + TypeScript.** No Rust or C++ components are added to the backend or the clients for the MVP.

Performance is pursued architecturally, where the measurable cost actually is:
- indexes matching the job-list filters (category, area, date, pay)
- compact list payloads and gzip, holding the 5 KB / 20-job budget
- server-side pagination at the page size the clients use
- the narrowest possible lock scope in `acceptApplicant`
- connection pooling; Redis for USSD session state and rate limiting

### Rationale
- **No driver calls for it.** The seven drivers in §2 concern download size, payload size, I/O waiting, a human verification step, transactional consistency, shared rules and team capacity. A faster language addresses none, and worsens the first and last.
- **Driver 3 bounds the prize.** Application compute is ~1–3% of a request; the rest is Postgres and provider I/O. The gain is not worth a boundary.
- **Driver 4 removes the stated use case.** MVP verification is an admin decision with NIA mocked. There is no verification computation to move.
- **The hot paths are already native.** TLS is OpenSSL, the database is Postgres, SQLite under Room is C, and the JPEG encoders behind `Bitmap.compress` and ImageIO are native. WERK already runs compiled native code everywhere it matters, through libraries the team does not maintain.
- **Consistency with ADR-001.** That ADR rejected microservices primarily on development and operational overhead at this team's scale. A second language carries the same shape of cost, for less benefit, and additionally splits the business rules that ADR-001 deliberately kept together.
- **It preserves `architecture.md` §3's stated reason for the stack** — one language shared with the web.

## 9. Consequences

**Positive**
- One toolchain, one test setup, one CI path; any team member can work anywhere in the backend.
- Business rules stay in one place, so app, web, USSD and offline sync provably share them.
- The slot check and payment records stay in a single transactional runtime.
- No native binaries reach the clients, protecting the 10 MB budget.
- Types are shared with the Next.js web app.

**Negative — accepted explicitly**
- **We give up the ~1–3% of request latency** that native application code could recover, and any future workload that is genuinely CPU-bound will need Option C rather than being handled natively from the start.
- **No deterministic memory or latency control.** Garbage-collection pauses are possible under load. Acceptable at demo scale; it would matter at a scale WERK is not built for.
- **Node is single-threaded per process.** A genuinely CPU-heavy task would block the event loop, so any such work must go to a background job or a worker thread, as a deliberate discipline rather than something the runtime enforces.
- The figures in §3 are **estimates, not measurements**. The decision rests on an order-of-magnitude argument that has not yet been verified against a running system.

## 10. Constraints & follow-up

- **No CPU-heavy work in a request handler.** Anything expensive goes to a background job (consistent with ADR-001's rule that provider calls never run inside a transaction).
- **Profile before optimising.** A performance claim needs a measurement against seed data from `infra/seed/`, not intuition — in either direction, including this ADR's own numbers.
- **Measure the budgets, don't assume them.** Record the gzipped size of a realistic 20-job page and the AAB size before each demo (the `performance-budget` skill).
- **The `IdentityVerifier` interface stays in place.** It is how a real NIA provider — or a native implementation — would be substituted without touching the identity module's rules.

**Revisit this decision if** profiling on seed data shows application compute exceeding ~20% of request wall-clock time on a hot path; or scope changes to add a genuinely CPU-bound feature (on-device liveness or face matching, media transcoding, cryptography at volume). Note that the first two are listed out of scope in `research.md` §5, so such a change is a **scope decision first** and a language decision second. The remedy would then be Option C — one measured native module behind an interface — not a polyglot rewrite.

**Related ADRs:** ADR-002 authentication (`adr-002-authentication.md`), ADR-003 offline sync & idempotency (`adr-003-offline-sync-and-idempotency.md`), ADR-004 payments, record-only (`adr-004-payments-record-only.md`).
