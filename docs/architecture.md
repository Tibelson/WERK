# WERK — Architecture (built for Ghanaian constraints)

> Design rule: **every core action must work on the weakest channel we support.** If a feature cannot be done on USSD, the USSD user still needs a simpler path to do it (for example an SMS link or an agent).

---

## 1. Constraints we design for

| Constraint | Consequence for design |
|---|---|
| Many users have **low-end Android phones** (little RAM and storage) | Small APK, few dependencies, no heavy animations, images compressed |
| **Data is bought in small bundles** and is expensive relative to income | Tiny API payloads, pagination, no autoplay media, cache aggressively |
| **Network is patchy** (indoors, markets, moving vehicles) | Offline-first mobile apps, outbox queue, idempotent APIs |
| Some users have **feature phones only** | USSD + SMS channel with the same backend |
| **Addresses are informal** | Area + landmark + optional GhanaPost GPS digital address |
| **Trust is low** between strangers | Verification tiers, agreement snapshot, two-sided completion, reports |
| **Power outages** | Short sessions, save state locally, resume flows |
| Payments are **cash / Mobile Money** | Record agreed pay. No escrow in the MVP. |

## 2. System overview

**Architectural style: modular monolith.** WERK runs as one deployable backend with five business modules: Identity & Verification · Jobs, Matching & Assignments · Task Completion & Disputes · Payment Records · Notifications & Reputation. Each module owns its own tables. The full option comparison against microservices and the reasoning are in **`adr-001-backend-architecture.md`**.

```mermaid
flowchart LR
  subgraph Clients
    A[Android app<br/>Kotlin + Compose<br/>offline-first]
    I[iOS app<br/>SwiftUI<br/>offline-first]
    W[Web: poster dashboard + admin<br/>PWA, low-bandwidth]
    F[Feature phone]
  end

  F -- dials *XXX# --> T[Telco]
  T --> AG[USSD/SMS aggregator<br/>sandbox for course]
  AG -- HTTP callback --> USSD[USSD handler]

  A & I & W -- HTTPS JSON --> API[REST API<br/>Node.js + TypeScript]
  USSD --> CORE
  API --> CORE[Modular monolith: 5 modules<br/>Identity · Jobs & Assignments · Tasks & Disputes<br/>Payment Records · Notifications & Reputation]
  CORE --> DB[(PostgreSQL)]
  CORE --> R[(Redis<br/>USSD sessions, OTP, rate limits)]
  CORE --> S3[(Object storage<br/>ID images, encrypted)]
  CORE --> Q[Job queue<br/>notifications]
  Q --> AG
  Q --> PUSH[FCM / APNs push]
```

**Key point:** USSD, the mobile apps and the web all call the **same core services**. Only the presentation layer differs.

## 3. Tech stack (final — fixed at milestone 5, see `milestones/README.md`)

| Layer | Choice | Why |
|---|---|---|
| Backend | **Node.js + TypeScript (Express 5)**, modular monolith | One language with the web; good aggregator SDKs. `adr/adr-001`, `adr/adr-005` |
| DB | **PostgreSQL** (+ PostGIS optional for "near me") | Relational data, transactions for accepting applicants |
| Cache/session | **None** | Dropped at milestone 5: USSD state is the aggregator's `text` path (§7), OTP codes and limits live in Postgres. `adr/adr-008` |
| Web | **Next.js**, API called from its server, client generated from `openapi.yaml` | Poster dashboard + admin. PWA parts (manifest, service worker) not built yet. `adr/adr-006` |
| Android | **Kotlin + Jetpack Compose** | See `android.md`, `adr/adr-007` |
| iOS | **Swift + SwiftUI** | See `apple.md`, `adr/adr-007` |
| USSD/SMS | **Africa's Talking**, shared USSD code | Ghana sandbox + simulator; GHS 0.053/SMS, GHS 900/month shared code (Dec 2026). `adr/adr-008` |
| Push | FCM (Android), APNs (iOS) | Free |
| Hosting | **Render (Frankfurt)**: API + web services, Render Postgres, 1 GB disk for ID images | ≈ GHS 241/month hosting for a pilot; free tier for the demo. `adr/adr-008` |

## 4. Data model (core tables)

```
users            id, phone (unique), name, role[worker|poster|agent|admin],
                 verification_tier, area, lang, created_via[app|web|ussd|agent], created_at
                 agent_id (who registered them), confirmed_at (NULL = agent-registered, not yet confirmed)
worker_profiles  user_id, categories[], bio, rating_avg, jobs_completed
poster_profiles  user_id, type[business|individual], business_name, verified_business
verifications    id, user_id, id_type[ghana_card|voter|passport], id_number_hash,
                 image_key, status[pending|approved|rejected], reviewed_by, reviewed_at
jobs             id, poster_id, title, category, description, pay_amount_pesewas,
                 pay_unit[hour|shift|task], area, landmark, gps_address, lat, lng,
                 starts_at, duration_minutes, slots, status[open|filled|in_progress|completed|cancelled],
                 short_code (e.g. "J4821" for USSD/SMS), created_at, updated_at
applications     id (client UUID), job_id, worker_id, status[pending|accepted|rejected|withdrawn],
                 channel[android|ios|web|ussd|agent], created_at
                 UNIQUE(job_id, worker_id)
agreements       id, job_id, worker_id, pay_amount_pesewas, pay_unit, starts_at,
                 location_text, accepted_at        -- frozen snapshot of the terms
completions      agreement_id, worker_confirmed_at, poster_confirmed_at,
                 poster_marked_paid_at, worker_confirmed_paid_at
reports          id (client UUID), agreement_id, reporter_id, type[no_show|not_paid|unsafe|other],
                 details, status[open|resolved], resolution, created_at
ratings          agreement_id, rater_id, ratee_id, stars, comment
sync_ops         idempotency_key (PK), user_id, op_type, result, created_at
device_tokens    token (PK), user_id, platform[android|ios]   -- push; owned by notifications
scheduled_notifications  agreement_id, recipient_id, kind (unique together), due_at, expires_at,
                         status, attempts, next_attempt_at, lease_token, lease_until, failure_reason
```

Store money as **integer pesewas** to avoid floating-point errors.

## 5. Job lifecycle (state machine)

```
Job:        open ──(slots filled)──> filled ──(start time)──> in_progress ──> completed
              └────────────(poster cancels)───────────────> cancelled

Application: pending ──> accepted  (creates Agreement + SMS/push to worker)
                    └──> rejected
                    └──> withdrawn (by worker)

Agreement completion:
  worker confirms done  ─┐
                          ├─> both confirmed → completed → ratings unlocked
  poster confirms done  ─┘
  either side → report → admin queue (completion frozen until resolved)
  no confirmation 48h after end → auto-prompt via SMS → admin flag after 7 days
```

Accepting an applicant must run in a **DB transaction** with a slot check so the poster never accepts more workers than the job's slots.

## 6. API (REST, versioned)

Scheduled reminders run internally after database migration. They use the existing
agreement, completion and report state and require no new client endpoint.

```
POST /v1/auth/otp/request           {phone}
POST /v1/auth/otp/verify            {phone, code} → {access_token, refresh_token}
POST /v1/auth/token/refresh         {refresh_token} → rotated pair
GET  /v1/jobs?category=&area=&from=&min_pay_pesewas=&verified_only=&cursor=&fields=compact
GET  /v1/jobs/:id
POST /v1/jobs                       (poster)
GET  /v1/jobs/:id/applications      (poster) applicant list
POST /v1/jobs/:id/applications      Idempotency-Key header
POST /v1/applications/:id/accept    (poster) Idempotency-Key — transactional slot check
POST /v1/applications/:id/reject
POST /v1/applications/:id/withdraw  (worker, before acceptance)
GET  /v1/me
PATCH /v1/me                       {name?, area?, lang?, categories?, bio?}
PUT  /v1/me/devices                {platform, token}  push registration (upsert)
DELETE /v1/me/devices              {token}            on sign-out
GET  /v1/agent/workers             (agent) workers I registered, phones masked
POST /v1/ussd/callback?key=        Africa's Talking callback (form-encoded → "CON …"/"END …")
GET  /v1/me/applications
GET  /v1/me/agreements?state=upcoming|completed|all
GET  /v1/agreements/:id
POST /v1/agreements/:id/complete    Idempotency-Key
POST /v1/agreements/:id/paid        Idempotency-Key  {declaration}
POST /v1/agreements/:id/reports     Idempotency-Key
POST /v1/agreements/:id/ratings     Idempotency-Key
POST /v1/verifications              multipart (ID image, compressed client-side)
POST /v1/sync                       batch of queued offline ops
GET  /v1/sync/changes?since=<cursor>

admin (staff only, every action audited)
GET  /v1/admin/verifications?status=pending
GET  /v1/admin/verifications/:id/image      → short-lived signed URL
POST /v1/admin/verifications/:id/decision   {decision, reason}
GET  /v1/admin/reports?status=open&type=
POST /v1/admin/reports/:id/resolve          {resolution}

not yet in openapi.yaml (Stage 7 — aggregator not chosen)
POST /ussd/callback                 (aggregator → us)
POST /sms/inbound                   (optional SMS replies)
```

The machine-readable contract is **`openapi.yaml`** — it is authoritative, and
this list is the overview. The USSD and SMS webhooks are deliberately absent
from it: their payload shape is defined by whichever aggregator we get sandbox
access to (§3), and guessing it would be worse than an explicit gap.

**Payload discipline:** `fields=compact` returns only what a list row needs (~200 bytes per job). Use cursor pagination with a page size of 20 and gzip/brotli enabled.

**Agreement tabs:** `/v1/me/agreements` filters before pagination. `completed`
means both sides confirmed the work; `upcoming` means either confirmation is
missing, including an absent completion row. This matches `completion.is_complete`
and the mobile tabs, independently of start time, payment or open reports. Omitted
state or `all` returns both groups; invalid states return 400. The tasks use case
classifies bounded batches from the jobs public API, so each module reads only its
own tables and later matches are not lost behind a page of nonmatching rows.

## 7. The USSD version

### How it works
1. The user dials the short code (sandbox: the simulator's code).
2. The aggregator POSTs `sessionId, phoneNumber, text` to `/v1/ussd/callback?key=…` (Africa's Talking).
3. We reply with `CON <menu>` (continue) or `END <message>` (finish).
4. **No session store.** Africa's Talking resends the whole input path (`1*1*2`) on every key press, so the path
   *is* the session; the handler replays it deterministically. Writes run under an idempotency key derived from
   (sessionId, path), so an aggregator retry never applies twice. (This replaced the earlier Redis plan: it removed
   a moving part and a callback can land on any server.)
   Because the lists are looked up again on every press, a choice from a list is the **job's code, never its
   position**: a position would silently become another job when one fills, starts or is posted.
   USSD sessions time out quickly, so every flow is **≤ 5 screens**.

### Rules
- Each screen must stay **within roughly 160 characters**. Number every option.
- No free-text entry except short numbers/codes.
- Jobs in a list are numbered by the digits of their code (`4821.` for J4821), which any keypad can type; `J4821` works too.
- SMS reminders say "option 3" and "choose 5": the main menu keeps its numbers.
- **Wrong keys:** a key the screen didn't offer shows the same screen again under "Wrong key. Try again.", and the
  handler skips it from then on (the aggregator keeps resending it). In the job list the line is "Wrong key. Type the
  job number:". A job number with no open job behind it is not skipped, because that depends on the database: it
  shows "J4821 is not on the list now.", and 0 goes back. The same goes for a job that
  fills or starts before Apply is pressed.
- Long titles and places are shortened to fit, never the options.
- Show the **job short code** (e.g. J4821) so users can refer to it by SMS or to an agent.
- Send details that don't fit **by SMS** ("Details sent by SMS").
- First-time dialers get an account on their **first apply** (phone only, `created_via=ussd`), never on a menu view.
  A 3-screen sign-up before applying cannot fit the 5-screen limit, so the name is asked afterwards under
  *My account*. Their verification tier stays "phone only".
- An agent-registered number must confirm under *My account* (1. Yes / 2. No, remove me) before it can apply.

### Menu tree
```
Welcome to WERK
1. Find work
2. My applications
3. Confirm job done
4. Report a problem
5. My account
Or type a job code, like J4821   → straight to the job screen (3 screens to apply)

1 → Where do you want to work?  1. Adum 2. KNUST/Ayeduase 3. Suame 4. Kejetia 5. Any area
    (the "type" step was dropped: with it, apply took 6 screens)
  → List (3 per page, two lines each):
      Type the job number:
      4821. Waiter for a wedding
      Sat, GHS80/shift
      …
      9. More
      0. Back
  → Job: J4821 Waiter for a wedding / Adum, Chop bar / Sat 12 Dec 10:00, 8 hours / GHS80/shift, 3 places left
      1. Apply 2. Get details by SMS 0. Back
  → END "Applied to J4821. We will SMS you when the poster replies."

2 → END: last 3 applications: Applied, Accepted, Not selected or Withdrawn
3 → Which job did you finish? (3, by job number) → Did you finish the work? 1. Yes, done 2. Not done
  → Then: "Were you paid?" 1. Yes 2. No  (No + poster had marked paid → a not_paid report opens itself)
4 → Which job has the problem? (3, by job number) → 1. Poster did not come 2. I was not paid 3. I felt unsafe 4. Something else → END
5 → Account summary; or, for an agent-registered number, confirm/decline; or, with no name yet, enter name
```

The demo area list is hard-coded for Kumasi. In production it comes from the DB per region.

### SMS
- Outbound: OTP, accepted/rejected, reminder 2h before start, completion prompt
- Inbound (optional): `DONE J4821`, `HELP J4821` handled by `/sms/inbound`

## 8. The offline version

There are three meanings of "offline", and we support all three:

### 8.1 Offline-first mobile apps (Android + iOS)
- **Local DB is the source the UI reads from** (Room on Android, SwiftData on iOS).
- **Read path:** jobs, my applications and my agreements are cached. The UI shows "Last updated 10:42". Stale data is fine. Missing data is not.
- **Write path: Outbox pattern.**
  1. A user action (apply, confirm, report, rate) writes to the local DB **and** to an `outbox` table with a client-generated **UUID idempotency key**.
  2. The UI immediately shows a "Pending ⏳" state.
  3. A sync worker sends the outbox to `POST /v1/sync` when the network returns.
  4. The server records each key in `sync_ops`. A replayed op returns the stored result, so there are **no duplicate applications**.
  5. The server responds per op: `ok` / `rejected(reason)` (e.g. "job already filled"), and the UI updates.
- **Pull changes:** `GET /v1/sync/changes?since=cursor` returns only rows changed since the last sync.
- **Conflict rules (server wins, explained to the user):**
  - Applied offline but the job filled meanwhile → application rejected, notify "Job filled before you applied"
  - Completion confirmed offline → merge timestamps (both confirmations are additive, no conflict)
  - Report → always accepted

### 8.2 Assisted registration (agent mode, offline)
- An agent logs in on Android in **agent mode**.
- The agent registers a worker: name, phone, area, categories, consent checkbox and an optional ID photo (compressed to < 150 KB).
- The record is stored locally and queued. On sync the server creates the user and **sends an SMS to the worker's phone** to confirm. The account activates only after the worker replies or dials USSD and confirms, so agents can't register people without their knowledge.
- Records carry `created_via=agent` and `agent_id` for auditing.

### 8.3 Web PWA (light offline)
- The service worker caches the app shell + last-viewed jobs.
- The poster can draft a job offline. It posts when back online (same outbox idea using IndexedDB).

## 9. Identity verification tiers

| Tier | How | What it unlocks |
|---|---|---|
| 0 – Phone | SMS OTP or USSD session (phone is known) | Browse, apply to jobs |
| 1 – ID submitted | Upload Ghana Card / other ID photo | "ID pending" badge |
| 2 – ID verified | Admin reviews (MVP). Real NIA verification is **mocked** behind an interface `IdentityVerifier` so a real provider can replace it later. | "Verified" badge; posters can require verified workers |
| Business | Poster submits business name + location, reviewed by admin | "Verified business" badge |

Store only a **hash** of the ID number plus the encrypted image. Delete images after a retention period (e.g. 90 days after review).

## 10. Payments (MVP approach)

- The agreement records the **agreed pay**.
- The poster pays directly (cash/MoMo). The poster taps "Marked as paid" and the worker taps "I received payment" (or answers on USSD).
- A mismatch automatically creates a `not_paid` report.
- Future work: integrate a licensed payment aggregator for MoMo payouts. WERK should never hold the funds itself without a licence.

## 11. Location

- Required: **area** (from a list) + **landmark** text ("opposite Melcom, Adum")
- Optional: GhanaPost GPS digital address, lat/lng from the phone
- "Near me" on apps uses lat/lng with a simple radius query. USSD uses area only.

## 12. Notifications strategy

The current scheduler sends SMS only. Set `SCHEDULER_ENABLED=true` on a running
backend to scan at startup and every `SCHEDULER_INTERVAL_MS` (default 60000).
Accepted workers are eligible from two hours before the agreed start until
the start. From 48 hours to seven days after the agreed end, each party that
has not confirmed is eligible once. Missing duration disables this second step.
Cancelled jobs, open reports and deleted recipients suppress delivery.

Migration 0006 adds a durable queue with one row per agreement, recipient and
message type. Each pass claims up to 100 rows, with one-minute leases, a state
recheck and up to five attempts (waits of 1, 2, 4 and 8 minutes). A crash after
provider acceptance but before recording success can still duplicate an SMS.
No message body or phone number is stored in the queue. The scheduler never
confirms work or changes payments.

Target channel strategy for future push delivery

| Event | App user | USSD/feature phone user |
|---|---|---|
| Application accepted | Push + in-app | SMS |
| Reminder 2h before | Push | SMS |
| Completion prompt | Push | SMS ("Dial *XXX# option 3") |
| Report update | Push | SMS |

The planned policy for critical events is push first, then SMS if the push
isn't opened within 15 minutes. This fallback is not implemented.

## 13. Security & privacy

- JWT access (short-lived) + refresh tokens; refresh stored in Keychain/EncryptedSharedPreferences
- Rate limit OTP requests per phone and IP (Redis)
- Phone numbers are **masked** between parties until an application is accepted
- Role-based access control on every endpoint
- ID images in a private bucket, served to admins via short-lived signed URLs
- Consent screen + "delete my account" endpoint (Act 843)
- Audit log for admin actions and agent registrations

## 14. Repo structure

```
werk/
  backend/        Node + TS modular monolith (see ADR-001)
    src/modules/  identity/ jobs/ tasks/ payments/ notifications/   (one folder per business capability)
    src/channels/ http/ ussd/ sms/ sync/                             (adapters calling module use cases)
    src/shared/   auth, logging, idempotency, db
  docs/adr/       adr-001-backend-architecture.md
  web/            Next.js poster dashboard + admin (PWA)
  android/        Kotlin + Compose
  ios/            SwiftUI (Xcode project)
  docs/           research.md, architecture.md, android.md, apple.md
  infra/          docker-compose (postgres, redis), seed data
```

## 15. Testing plan

- **API**: unit tests for the state machine + integration tests for accept-with-slot-limit and idempotent sync
- **USSD**: scripted tests that post `text` sequences ("1*2*4821*1") to `/ussd/callback`
- **Offline**: toggle airplane mode → apply → reconnect → assert exactly one application server-side
- **Low-end**: run Android on an emulator with ~2 GB RAM and a throttled network (2G/EDGE profile)

## 16. Demo script (5 minutes)

1. Poster (web) posts "Waiter, Sat, GHS80" → gets short code J4821
2. Worker A (Android, **airplane mode**) applies → shows Pending → reconnect → synced
3. Worker B (USSD simulator) finds J4821 and applies
4. Poster accepts both → Android push + SMS to USSD user
5. Both sides confirm completion. Worker B says "not paid" on USSD → report appears in the admin queue
6. iOS app shows the same job list with an iOS-native UI
