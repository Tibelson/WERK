# ADR-001: Backend Architectural Style

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | Modular monolith |
| **Related docs** | `architecture.md` (how we build it), `research.md` (scope) |
| **Reference** | Tukhtarov, V. *Software Architecture Principles Every Team Should Know.* devPulse, 7 Aug 2026. https://devpulse.com/insights/software-architecture-principles/ |

---

## 1. Principles we apply

The article's central message is that good architecture is not about using the most advanced architectural style. It means organising a system so that responsibilities are clear, changes stay contained, dependencies are controlled, and failures can be understood and recovered from.

| Principle | How it applies to WERK |
|---|---|
| Separation of concerns | Keep identity, jobs, task completion, payment records and notifications separate |
| Single responsibility | Each module has one clearly defined responsibility |
| High cohesion | Related business rules live together (e.g. all assignment rules in the Jobs module) |
| Loose coupling | Modules talk through defined interfaces, never through each other's internals or tables |
| DRY | One authoritative implementation of shared rules, such as job eligibility and assignment validation, used by **every channel** (app, web, USSD) |
| Explicit communication | Define how requests and events move between modules |
| Resilience | Plan for failures in SMS, push and identity-verification providers |
| Observability | Record meaningful events, errors and metrics so problems can be traced |
| Security by design | Protect identity, location, payment and work information at every boundary |

**Key rule from the article:** boundaries follow **business capabilities**, not technical folders such as `controllers/`, `services/` and `repositories/`.

## 2. Architectural drivers (WERK-specific requirements)

1. Two workers must never be accepted into the same slot. Job slots must not be over-assigned.
2. Payment status must never be recorded twice or contradict itself. (In the MVP, WERK records agreed pay and paid/received confirmations. It does not move money; see `research.md` §8.)
3. An SMS or push failure must not stop a poster from creating a job.
4. A failure at the identity-verification provider must not corrupt an existing worker profile.
5. Workers and posters see the same job and assignment status on **every channel**: Android, iOS, web, USSD/SMS and synced offline actions.
6. A small student team must be able to build, test and demo it within one semester.

## 3. Option A: Modular monolith (selected)

**One deployable application, internally split into business modules.** Each module owns its business rules and its tables and exposes defined operations to the other modules. All modules share one PostgreSQL database, but a module never queries another module's tables directly.

```mermaid
flowchart TB
  subgraph CH[Access channels]
    WEB[Poster web / Admin]
    MOB[Worker mobile apps<br/>Android · iOS]
    AGT[Assisted access<br/>agent mode]
    USSD[USSD / SMS adapter]
  end

  subgraph APP[WERK application: one deployable unit]
    ENTRY[API / request entry layer]
    UC[Use cases / application layer]
    subgraph MODS[Business modules]
      ID[Identity & Verification]
      JOBS[Jobs, Matching & Assignments]
      TASK[Task Completion & Disputes]
      PAY[Payment Records]
      NOTE[Notifications & Reputation]
    end
    BG[Background jobs]
  end

  DB[(Shared PostgreSQL<br/>tables owned per module)]
  EXT[External providers<br/>SMS · push · ID verification]
  OBS[Logging, metrics,<br/>audit, error monitoring]

  WEB & MOB & AGT & USSD --> ENTRY --> UC --> MODS
  MODS --> DB
  BG --> EXT
  NOTE --> BG
  APP -.-> OBS
```

### Walkthrough: a chop bar in Adum posts a weekend waiter job
1. The poster submits the job through the web dashboard.
2. The request enters through the API layer.
3. The **Jobs** module validates the job and stores it.
4. A worker finds the job on Android, or on USSD as short code J4821.
5. When the poster accepts the worker, **Jobs** checks for a free slot and creates the agreement **in one database transaction**.
6. **Notifications** queues an SMS/push through a background job. If the SMS provider is down, the job is retried and the agreement is unaffected.
7. **Task Completion** handles the two-sided "done" confirmation and any disputes.
8. **Payment Records** records "marked paid" / "received". A mismatch opens a dispute.

**The shared-database trade-off is deliberate:** each module owns its tables and accesses them only through its own code. If this rule is broken, the modules become tightly coupled even though the folders look separate.

## 4. Option B: Microservices

**Independently deployed services, each owning one business capability and its own database.**

```mermaid
flowchart TB
  subgraph CH[Access channels]
    WEB[Poster web / Admin]
    MOB[Worker mobile apps]
    AGT[Assisted access]
    USSD[USSD / SMS adapter]
  end

  GW[API gateway]

  subgraph SVC[Independent services]
    IDS[Identity Service]
    MKT[Marketplace Service<br/>jobs, matching, assignments]
    TSK[Task Service<br/>completion, disputes]
    PYS[Payment Service]
    NTS[Notification Service]
  end

  subgraph DATA[Service-owned data]
    IDB[(Identity DB)]
    MDB[(Marketplace DB)]
    TDB[(Task DB)]
    PDB[(Payment DB)]
    NDB[(Notification data)]
  end

  BRK{{Message broker<br/>business events}}
  EXT[External providers]
  OBS[Centralised logging,<br/>metrics, tracing, audit]

  WEB & MOB & AGT & USSD --> GW
  GW --> IDS & MKT & TSK & PYS
  IDS --> IDB
  MKT --> MDB
  TSK --> TDB
  PYS --> PDB
  NTS --> NDB
  MKT -- JobPosted / WorkerAccepted --> BRK
  BRK --> NTS & TSK
  NTS --> EXT
  IDS --> EXT
  SVC -.-> OBS
```

### Walkthrough: same job
1. The gateway routes the request to the **Marketplace Service**, which validates and stores the job.
2. The service publishes a `JobPosted` event to the broker.
3. The **Notification Service** consumes the event and alerts suitable workers.
4. On acceptance, Marketplace prevents double assignment within its own database.
5. The **Task** and **Payment** services handle completion and payment records.

Services use synchronous APIs when an immediate answer is needed and events when work can happen later. A notification, for example, doesn't need to finish before job creation is confirmed.

**Cost:** the system must handle delayed events, retries, duplicate messages and partial failures. A lost network response must never record a payment or an assignment twice, so every service needs idempotency and distributed tracing.

## 5. Comparison

| Design consideration | A: Modular monolith | B: Microservices |
|---|---|---|
| Deployment | One application | Many independent services |
| Business boundaries | Internal modules | Service boundaries |
| Data ownership | Shared DB, logical ownership | Separate DB per service |
| Communication | In-process interfaces (+ background jobs) | Network APIs + events |
| Slot-safe job assignment | One DB transaction | Needs careful coordination |
| Consistency across channels (app/USSD/offline sync) | One source of truth | Eventually consistent |
| Failure isolation | Limited (one process) | Better between services |
| Independent scaling | Limited | Supported |
| Monitoring complexity | Low | High (tracing across services) |
| Dev + ops overhead | Low | High |
| Fit for a semester project | Good | Poor |

## 6. Design-review questions (selected from the article's checklist)

| Question | Answer for WERK |
|---|---|
| What changes most often? | Job fields, USSD menus, notification rules. All of these are module-internal changes. |
| What happens when one component fails? | Provider failures are isolated behind adapters with timeouts + retries. The app process is the single point of failure, which is acceptable at demo scale. |
| Where do business capabilities live? | In the five modules below |
| Who owns the data? | One module per table (see `architecture.md` §4) |
| What are the public contracts? | REST API `/v1/*`, USSD callback, the `/v1/sync` batch API |
| How are failures observed and recovered? | Structured logs with request IDs, error monitoring, audit log, idempotency keys, retrying background jobs |
| What is the simplest structure that protects the next important change? | A modular monolith with enforced module boundaries |

The requirements in §2 don't call for microservices. The assignment and payment-record consistency requirements actually count **against** distributed services at this stage.

## 7. Decision

WERK's backend will be a **modular monolith** with these modules:

| Module | Owns (tables) | Exposes to other modules |
|---|---|---|
| **Identity & Verification** | `users`, `worker_profiles`, `poster_profiles`, `verifications` | `getUser`, `getVerificationTier`, `IdentityVerifier` interface (mocked NIA) |
| **Jobs, Matching & Assignments** | `jobs`, `applications`, `agreements` | `postJob`, `apply`, `acceptApplicant` (transactional slot check), `getAgreement` |
| **Task Completion & Disputes** | `completions`, `reports` | `confirmDone`, `openReport`, `resolveReport` |
| **Payment Records** | payment-status fields / `payment_events` | `markPaid`, `confirmReceived` (mismatch → `openReport`) |
| **Notifications & Reputation** | `ratings`, notification log | `notify(event)` (queued), `rate` |

Cross-cutting (not business modules): auth middleware, the **USSD adapter** (it translates menu input into calls to the same use cases), the `/v1/sync` handler, `sync_ops` idempotency, logging and audit.

## 8. Rationale

- **Clear boundaries without distributed overhead.** The five capabilities are separated in code, and we deploy one service.
- **Consistent assignment.** The slot check and agreement creation happen in one transaction, and this holds for app, web, USSD and offline-synced requests.
- **Contained provider failures.** SMS, push and ID verification sit behind adapters and run in background jobs with retries.
- **Low operational load.** There are no message brokers, per-service databases or distributed tracing to run.
- **Room to evolve.** If one capability later needs independent scaling (most likely Notifications or the USSD adapter at high volume), its module boundary is where we split it out.

This follows the article's guidance to optimise for the next real change rather than for architectural purity.

## 9. Consequences

**Positive**
- Clear separation of business responsibilities
- Simpler development, testing and deployment
- Easy transactional consistency for assignments
- Lower operational complexity

**Negative**
- Modules can't be deployed or scaled independently
- A crash in the main process affects all capabilities
- Boundaries can erode if the rules below aren't enforced

## 10. Constraints & follow-up

- A module accesses **only its own tables**. Cross-module reads go through the owning module's exported functions. Enforce this with a lint rule (e.g. `eslint-plugin-boundaries` or dependency-cruiser) in CI.
- Every external integration gets a timeout, a retry with backoff, and an error path that leaves core data unchanged.
- Centralised structured logging with request IDs, error monitoring, and an audit log for admin and agent actions.
- **Revisit this decision** if a capability develops very different scaling, availability or deployment needs.

**Next ADRs:** ADR-002 authentication (`adr-002-authentication.md`), ADR-003 offline sync & idempotency (`adr-003-offline-sync-and-idempotency.md`), ADR-004 payments, record-only (`adr-004-payments-record-only.md`).

**Accepted since:** ADR-005 backend implementation language — one language (Node + TypeScript), no Rust/C++ components. Applies this ADR's overhead-at-team-scale reasoning to the language choice.
