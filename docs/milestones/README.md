# WERK — Course milestones 2 to 5

One page per review: what each milestone asks for, where the evidence is, and what is still open.
Everything links to the living documents in `docs/`, so this page never disagrees with them.

| Milestone | Week | Asked for | Evidence | State |
|---|---|---|---|---|
| **2. Two design options** | 4 | Diagrams of two genuinely different architectures, and the first decision record | [ADR-001](../adr/adr-001-backend-architecture.md): modular monolith vs microservices, each with a mermaid diagram and the same walkthrough | ✅ |
| **3. Web and backend review** | 5 | Web and backend design decisions, a draft API contract, a threat model | ADR-001, [ADR-002](../adr/adr-002-authentication.md), [ADR-004](../adr/adr-004-payments-record-only.md), [ADR-005](../adr/adr-005-backend-implementation-language.md), [ADR-006](../adr/adr-006-web-client.md); [`openapi.yaml`](../../openapi.yaml); [threat model](../threat-model.md) | ✅ |
| **4. Mobile review and first demo** | 7 | Mobile and offline design decisions, and a demo showing the same information on a web and a mobile screen | [ADR-003](../adr/adr-003-offline-sync-and-idempotency.md), [ADR-007](../adr/adr-007-mobile-clients.md), [`android.md`](../android.md), [`apple.md`](../apple.md); demo below | ✅ |
| **5. Final design decisions** | 8 | Final backend, web and mobile technology, hosting and cost, a comparison table and a cost estimate | [ADR-008](../adr/adr-008-hosting-and-cost.md) and the summary below | ✅ |

---

## Milestone 2 — Two design options

**Option A, modular monolith (chosen).** One deployable with five business modules (identity, jobs, tasks, payments, notifications), each owning its tables. Channels (HTTP, sync, USSD) hold no business rules. Accepting an applicant is one database transaction with a row lock, so a job can never take more workers than it has slots.

**Option B, microservices.** Separate services per capability talking over a message broker. The slot guarantee would then need a distributed protocol, and every service would need idempotency and tracing.

Both are drawn and walked through the same scenario in [ADR-001](../adr/adr-001-backend-architecture.md) §3–§5. The decision (§7) is the monolith, accepting a single point of failure (§9).

## Milestone 3 — Web and backend review (ten minutes)

| Talk about | Document |
|---|---|
| Backend style and boundaries | ADR-001; enforced by `npm run be:boundaries` (0 violations) |
| One backend language | ADR-005 |
| Sign-in: phone + SMS code, short-lived tokens | ADR-002 |
| Money: WERK records payment, never moves it | ADR-004 |
| Web app: Next.js, API called only from its server, typed client generated from the contract | ADR-006 |
| API contract (draft, now implemented) | `openapi.yaml`: 30+ endpoints, typed errors, cursor paging; lint-clean with Redocly |
| Threat model | [`threat-model.md`](../threat-model.md): STRIDE per component, WERK-specific abuse cases, residual risks |

**Risks to raise in the review**, all from the threat model and all checked against the code:

| Risk | Why it matters |
|---|---|
| ✅ Fixed: sign-in codes were never sent by SMS | Now sent by SMS after the code is saved, never by push and never logged. |
| ✅ Fixed: the wrong-code attempt limit never took effect | Failed attempts (and wrong agent invite codes) now commit; the code locks after 5. |
| ✅ Fixed: development defaults could run in production | Unset `NODE_ENV` now means production, and production refuses to start with default secrets or the fake SMS provider. |
| Idempotency keys are not scoped to the user who sent them | A key replayed by another user returns the first user's result. |
| No HTTP security headers, no per-IP rate limit | Standard hardening, not yet done. |
| Admins sign in with phone + code only; tokens can't be revoked early | A SIM swap gives full admin access, including ID images. |

## Milestone 4 — Mobile review and first demo

**Decisions:** two native apps rather than one cross-platform codebase (ADR-007); offline-first with a local outbox, one batch sync endpoint, per-operation idempotency keys and server-wins conflicts (ADR-003).

**Demo: the same job on a web screen and a phone screen.** On 15 Dec 2026 a poster posted a job from the web dashboard. The iPhone app pulled it through `GET /v1/sync/changes` and showed the same title, pay, time, place, places left and USSD code.

| Web: poster dashboard | iPhone: worker app |
|---|---|
| ![Web job J2529](img/m4-web-job-J2529.jpg) | ![iOS job J2529](img/m4-ios-job-J2529.png) |

The same job is reachable on a feature phone by dialling the USSD code and entering `J2529`. The full cross-channel demo (`architecture.md` §16) runs as `scripts/demo/demo-check.ts`, and all 7 steps pass.

**Mobile gaps to raise:**
- Android keeps tokens in plain app-private storage, not Keystore.
- Neither app has Delete Account.
- Android has no Alerts tab or filter (iOS has both).
- Both apps list jobs that have already started.

## Milestone 5 — Final design decisions

After this week the architecture is fixed.

### Final choices

| Layer | Chosen | Alternatives considered | Why (driver) | Record |
|---|---|---|---|---|
| Backend style | Modular monolith | Microservices | One transaction guarantees slots; small team | ADR-001 |
| Backend language | Node.js + TypeScript (Express 5) | Rust/C++ components; polyglot | Time goes to the database and network, not CPU | ADR-005 |
| Database | PostgreSQL 16 | (none seriously) | Transactions and row locks for accepting applicants | ADR-001 |
| Cache | **None** (Redis dropped) | Redis | Nothing uses it: USSD state is in the request path, OTP and limits are in Postgres | ADR-008 |
| Auth | Phone + SMS code, JWT access (15 min) + refresh (30 days) | Server sessions; passwords | No passwords to forget on shared phones; stateless API | ADR-002 |
| Offline | Client outbox + `POST /v1/sync` + opaque change cursor | Direct REST with retries; CRDT replication | Exactly-once application from patchy networks | ADR-003 |
| Payments | Record declarations only | Mobile-money collection / escrow | Moving money needs a Bank of Ghana licence | ADR-004 |
| Web | Next.js, server-side API calls, generated client | Vite SPA; server templates | First-load JS 139–148 KB against a 200 KB budget | ADR-006 |
| Mobile | Native Kotlin/Compose + SwiftUI | Flutter; React Native; KMP | 1.98 MB Android release APK; native feel on iOS | ADR-007 |
| USSD / SMS | Africa's Talking, shared code | Hubtel, Arkesel | Ghana sandbox and simulator; no set-up fee for a shared code | ADR-008 |
| Hosting | Render, Frankfurt | Fly.io; Railway | Least operations work for a student team | ADR-008 |

### Hosting comparison

| | Render (chosen) | Fly.io | Railway |
|---|---|---|---|
| Ops effort | Lowest | Medium | Low |
| Nearest region | Frankfurt | Johannesburg | US / EU / Asia |
| Pilot hosting / month | ≈ $20 | ≈ $12–15 | ≈ $10–20 (usage) |
| Database upgrade path | Clear tiers | $4 → $38 jump | Usage-based |

### Cost estimate

Prices were read on 15 Dec 2026; 1 USD ≈ GHS 11.9. The pilot assumes 500 app workers, 200 USSD workers and 50 posters. Full working is in ADR-008 §10.

| | Per month |
|---|---|
| Hosting (API, web app, Postgres, 1 GB disk) | $20.25 ≈ GHS 241 |
| SMS (≈ 4,000 at GHS 0.053) | GHS 212 |
| USSD shared code | GHS 900 |
| USSD sessions (≈ 2,000 at GHS 0.03) | GHS 60 |
| **Total** | **≈ GHS 1,413 (≈ $119)** |

| One-off / yearly | |
|---|---|
| Google Play registration | $25 once |
| Apple Developer Program (TestFlight, push) | $99 / year |
| USSD session deposit | $100 once |
| **Course demo** | **GHS 0**: Render free services and the Africa's Talking sandbox |

USSD is about 64% of the monthly cost and hosting about 17%.

---

## Open items before deployment

All closed on 15 Dec 2026, each with tests that try to break it:

| Item | What was done |
|---|---|
| Sign-in codes not sent; attempt limit not holding; unsafe production defaults | Codes sent by SMS after commit; failed attempts commit; unset `NODE_ENV` means production and production refuses development secrets (`sign-in-security.test.ts`) |
| Idempotency keys not scoped to their user | Another user's key, or another operation, gets `409 IDEMPOTENCY_KEY_REUSED`; rejections roll back partial writes |
| Security headers, per-IP rate limits, daily SMS cap | `channels/http/protection.ts`; daily total of sign-in codes in the identity module |
| Android tokens in plain storage | Encrypted with an AndroidKeyStore key, migrated on first read |
| Delete Account | `DELETE /v1/me` (erase personal data, keep shared records as "Deleted user", tokens stop at once, refused while work is unfinished) on the API, Android, iOS and web |
| Jobs that have already started | Hidden from workers on every channel (`from` defaults to now; apps filter locally); posters keep their history |
| Web not a PWA | Manifest, service worker (app shell only), offline page, Post-a-job drafts |
| Web sign-in never refreshed | Refresh on 401, single-flight, via server actions or `/auth/refresh` |

Still needing a real-world step rather than code: an Africa's Talking account (USSD simulator, real SMS), a Firebase project and paid Apple account (real push), and the deployment itself.
