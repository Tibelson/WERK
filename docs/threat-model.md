# WERK threat model

Status: course MVP, checked against the code on branch `claude/pensive-chandrasekhar-9b750c` (Dec 2026).
Method: STRIDE per component, plus WERK-specific abuse cases. Ratings are **residual** risk
(after what the code already does) for a real launch, not for the sandbox demo.
Related: `architecture.md` §13, `research.md` §8 (Act 843), `AGENTS.md` rules 4–8.

---

## 1. Scope and assets

In scope: `backend/` (http, sync and USSD channels, five modules, providers), `web/` (poster
dashboard + admin), the token and cache storage of `android/` and `ios/`, Africa's Talking (SMS/USSD).
Out of scope: telco networks, the hosting platform, real NIA checks (mocked), money (WERK moves none).

| Asset | Where it lives | Why it matters |
|---|---|---|
| Phone numbers | `users.phone` (plain, unique), `otp_codes.phone`, agreement `contact_phone`, mobile caches | The account identifier *and* contact detail. Leaks enable spam, scams and harassment |
| ID images | Object store, AES-256-GCM at rest (`platform/providers/local-store.ts`) | The most sensitive data WERK holds (Act 843) |
| ID numbers | `verifications.id_number_hash`: unsalted SHA-256 (`identity/index.ts` `submitVerification`) | Never stored raw. The hash is the residual exposure |
| OTP codes | `otp_codes.code_hash`: salted scrypt, 5 min TTL, 5 attempts, single use (`identity/otp.ts`) | Whoever holds a code owns the account |
| Access / refresh tokens | HS256 JWTs, 15 min / 30 days (`identity/tokens.ts`, `platform/config.ts`) | Bearer credentials |
| Jobs, applications, agreements | `jobs`, `applications`, `agreements` | Agreement = frozen terms, the dispute record |
| Payment records | `payment_events` (append-only), `completions` columns (`modules/payments`) | Evidence in "not paid" disputes |
| Reports | `reports` (`modules/tasks`) | Safety reports (`unsafe`, `no_show`), free text |
| Location text | `jobs.area`, `landmark`, `gps_address`, `agreements.location_text` | Where a worker will physically be |
| Audit log | `audit_log` | Accountability for admins and agents |
| Secrets | `JWT_SECRET`, `STORAGE_SECRET`, `USSD_CALLBACK_KEY`, `AGENT_INVITE_CODE`, `AT_API_KEY` | Each one breaks a trust boundary on its own |

---

## 2. Data flow and trust boundaries

```mermaid
flowchart LR
  subgraph TB1["Trust boundary: user devices (untrusted)"]
    AND["Android app<br/>Room cache + outbox<br/>tokens encrypted (Keystore)"]
    IOS["iOS app<br/>SwiftData cache + outbox<br/>tokens in Keychain"]
    BR["Browser<br/>httpOnly cookies"]
    FP["Feature phone"]
  end

  subgraph TB2["Trust boundary: third parties"]
    TEL["Telco"]
    AT["Africa's Talking<br/>USSD gateway + SMS API"]
    PUSH["FCM / APNs<br/>(fake today)"]
  end

  subgraph TB3["Trust boundary: WERK servers"]
    WEB["Next.js server<br/>(server actions call API)"]
    API["Express backend /v1<br/>http · sync · ussd channels"]
    MOD["5 modules<br/>identity · jobs · tasks · payments · notifications"]
  end

  subgraph TB4["Trust boundary: data stores"]
    PG[("PostgreSQL")]
    OBJ[("Object store<br/>ID images, AES-256-GCM")]
  end

  AND -- "HTTPS JSON, Bearer JWT<br/>/v1/sync, /v1/*" --> API
  IOS -- "HTTPS JSON, Bearer JWT" --> API
  BR -- "HTTPS, cookie" --> WEB
  WEB -- "Bearer JWT (server-side)" --> API
  BR -. "GET /v1/files/:token<br/>(signed link, admin img)" .-> API
  FP -- "dials *384*…#" --> TEL --> AT
  AT -- "POST /v1/ussd/callback?key=…<br/>phoneNumber asserted by AT" --> API
  API --> MOD
  MOD --> PG
  MOD --> OBJ
  MOD -- "SMS (after commit)" --> AT
  AT -- SMS --> FP
  MOD -- "push (after commit)" --> PUSH --> AND & IOS
```

Key crossings: (1) device → API (bearer token); (2) aggregator → API (shared `?key=`; the
**phone number is asserted by the aggregator, not proven**); (3) API → data stores; (4) API →
SMS/push providers (message bodies leave WERK); (5) browser → `/v1/files/:token` (bearer link, no session).

---

## 3. Threat agents

| Agent | Goal | Main capability |
|---|---|---|
| Curious user | See other people's phones, applications, agreements, ID status | Valid account, edits requests, guesses ids |
| Fraudulent poster | Harvest worker phones, lure workers to a location, deny payment | Sign up as `poster` with OTP alone (no verification needed to post) |
| Fake worker | Take slots, fake completion, get a "verified" badge | Several SIMs, fake or borrowed IDs |
| Rogue agent | Register people without consent, collect numbers, spam SMS | Agent role (invite code), Android agent mode, `REGISTER_WORKER` sync op |
| SIM-swapper | Take over a worker, poster or **admin** account | Controls the victim's number, so receives the OTP |
| Outsider / scraper | Enumerate accounts, scrape phones, pump SMS, forge USSD callbacks | No account, or a cheap one; scripted requests |
| Insider admin | Browse ID images, settle disputes unfairly | `admin` role; DB or log access if also an operator |

---

## 4. STRIDE by component

Rating = residual risk. **H** high · **M** medium · **L** low.

### 4.1 Auth / OTP (`modules/identity/index.ts`, `otp.ts`, `tokens.ts`, `channels/http/middleware.ts`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Guess a 6-digit OTP | `randomInt` code; scrypt hash; 5 min TTL; 5 attempts per code; single use (`consumeOtp`) | Attempts are per code row, and 5 codes per 15 min are allowed, so 25 guesses per 15 min per phone (~0.2%/day). No per-IP cap | L |
| S | Non-production deploy returns the code | `dev_code` only when `NODE_ENV !== 'production'` Fixed 15 Dec 2026: unset `NODE_ENV` means production, and production refuses to boot with development secrets or the fake SMS provider (`config.ts` `productionProblems`) | L |
| S | SIM swap takes the account | none (phone = identity) | Inherent to OTP-only sign-in; no new-device alert, no second factor for admins | M (H for admins) |
| S | Refresh token used as access token | `typ` claim checked in `verifyToken` | – | L |
| S | Self-service agent sign-up | Invite code, timing-safe compare, checked after OTP proven | Wrong invite does **not** count as an OTP attempt: unlimited guesses during the 5 min the code is live. Demo code `WERK-AGENT-DEMO` applies outside production | M |
| T | Forge a JWT | HS256, `JWT_SECRET` ≥ 16 chars, no default | Single shared symmetric key; no rotation story | L |
| R | Deny a sign-in | `otp.verified` / `otp.failed` logs with masked phone | – | L |
| I | Account enumeration via OTP | Same 202 for known/unknown numbers; same `OTP_INVALID` for wrong code/unknown number | Agents get `PHONE_TAKEN` from `registerWorker` (agents only) | L |
| I | OTP or phone in logs | Code never logged; `maskPhone`; pino `redact` backstop (`platform/log.ts`) | – | L |
| D | Exhaust OTP endpoint / DB | 5 requests per phone per 15 min (Postgres count) | No IP or global limit; Redis is in `docker-compose` but unused | M |
| E | Stolen or old token after role change | `requireRole` re-reads role from DB; tier never in token | Tokens are stateless: **no revocation**, no refresh rotation/reuse detection; a stolen refresh token works for 30 days. `authenticate` alone does not check the user still exists | M |

### 4.2 HTTP API (`channels/http/routes.ts`, `app.ts`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Act on someone else's agreement / application | `loadAgreement` party check; `acceptApplicant` checks `job.poster_id`; applicants list checks owner | – | L |
| T | Accept more workers than slots | `SELECT … FOR UPDATE` on job row + count in one tx; `UNIQUE(application_id)`, `UNIQUE(job_id, worker_id)` | – | L |
| T | Mark own pay as received / settle alone | `recordPayment`: only poster may `marked_paid`, only worker may confirm | – | L |
| R | Deny a payment claim | `payment_events` append-only by convention | Not enforced in DB (no trigger/grants) | L |
| I | Phone numbers leak to the other side early | Serializers: poster sees applicant **without phone**; `contact_phone` only on an agreement; poster phone never on a job | A fraudulent poster can post a 50-slot job and accept everyone to harvest numbers (see 5.6) | M |
| I | Stack traces / SQL in errors | Single `errorHandler`, generic 500 | – | L |
| I | Browser-side hardening | `x-powered-by` off; `nosniff` on `/files` only | **No security headers** (HSTS, CSP, frame-ancestors) on the API; no `trust proxy`, so `req.protocol` in signed links is `http` behind a TLS proxy | L |
| D | Large bodies, request floods | JSON 1 MB, upload 2 MB + 64 KB, sync ≤ 50 ops, page sizes capped | **No global or per-user rate limit** on any route except OTP request | M |
| E | Cross-origin browser calls | No CORS middleware ⇒ browsers block cross-origin reads by default; web calls the API server-side | Fine today; becomes a gap only if a browser client calls the API directly | L |

### 4.3 Sync (`channels/sync/routes.ts`, `ops.ts`, `platform/idempotency.ts`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Push ops as another user | `authenticate`; `userId` from token; `partyAgreement` check per op | – | L |
| T | Replay an op to duplicate it | `runOnce`: key + work + result in one tx; replays return stored result; domain rejections stored too | – | L |
| T/I | **Reuse another user's key** | none | `findStored` looks up by `idempotency_key` only, **not scoped to `user_id` or `op_type`**. Keys double as application/report/user ids, which other parties see (a poster sees `application_id`). Replaying one returns the victim's stored result, and on `/accept` passes a non-agreement object to `afterAccepted` | M |
| T | Malformed payload poisons the outbox | Zod per op type; `VALIDATION_FAILED` returned as final | – | L |
| D | Large batches | ≤ 50 ops, sequential, own tx each | No rate limit on `/sync` | L |
| E | Worker runs agent-only op | `registerWorker` checks `agent.role === 'agent'` | – | L |

### 4.4 USSD callback (`channels/ussd/routes.ts`, `router.ts`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | **Forged callback = act as any phone** | Shared `?key=`, `timingSafeEqual`; wrong key logged | `phoneNumber` is trusted once the key matches: a leaked key allows applying, `marked_paid`/received, and **declining (deleting) an agent registration** for any number. No IP allowlist, no AT signature. `USSD_CALLBACK_KEY` defaults to `dev-ussd-key` **even in production** | H if key leaks; M overall |
| I | Key leaks through logs | App access log records `req.route.path ?? req.path`: **query string is not logged** (`middleware.ts`) | A reverse proxy or the aggregator's dashboard may log the full URL | M |
| T | Duplicate apply on retried screen | `runOnce` keyed on session + path | – | L |
| D | SMS pumping via "SMS me details" | none effective | See 5.3: dedupe key includes `sessionId`, and `recipient_id` is NULL so the unique constraint never fires | M |
| R | Who did what over USSD | `ussd.screen` log (masked phone, depth) | – | L |

### 4.5 ID upload and admin image view (`channels/http/files.ts`, `local-store.ts`, routes `/verifications`, `/admin/verifications/:id/image`, `/files/:token`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Upload a non-image / polyglot | JPEG magic bytes checked; 2 MB cap; served with `nosniff` | No re-encoding; EXIF (GPS) kept | L |
| T | Path traversal in object key | Server-generated `verifications/<uuid>`; regex + `..` check in `path()` | – | L |
| R | Admin views an ID without trace | `verification.image_viewed` audit row when the link is issued; decisions audited | Audit is on **issuing** the link, not on fetching it | L |
| I | Disk or backup theft | AES-256-GCM, random IV, auth tag, files `0600` | Key = SHA-256 of `STORAGE_SECRET`, which **defaults** to `dev-storage-secret-change-me` with no production guard; local disk, not a private bucket | M |
| I | Signed link shared or leaked | HS256 link with its own key, 5 min TTL, `no-store` | Bearer link: not bound to the admin, not single use. Token is in the path (not logged by the app; may be by a proxy) | M |
| I | ID-number hash reversed | SHA-256 of normalised number | **Unsalted**. Ghana Card numbers (~10^10 values) can be brute-forced from a DB dump | M |
| D | Storage filling | 2 MB per upload | Unlimited uploads per user | L |

### 4.6 Admin panel (`web/src/app/admin`, `requireRole('admin')`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Become admin | `admin` not in the self-sign-up role enum; seeded only; role re-read from DB per request | Admin sign-in is **phone OTP only**: a SIM swap gives full admin | H |
| T | CSRF on admin actions | httpOnly `sameSite=lax` cookies; Next server actions check origin | – | L |
| R | Unfair decisions | `audit_log` for verification decisions, report resolutions, image views | Listing queues is not audited; `audit_log` not write-protected in DB | L |
| I | XSS reads tokens | Tokens in httpOnly cookies, never localStorage (`web/src/lib/auth/session.ts`); `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` | **No CSP** in `next.config.ts` | L |
| E | Admin over-reach | Single `admin` role | No separation (reviewer vs. disputes); one admin sees every ID | M |

### 4.7 Mobile local storage (`android/…/SessionStore.kt`, `ios/…/SessionStore.swift`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| I | Token theft from device | iOS: Keychain, `AfterFirstUnlockThisDeviceOnly`. Android: app-private storage, `allowBackup=false` | Android tokens in **plain SharedPreferences, not Keystore** (`TODO(stage 7)`; build-stages Stage 5 notes). Rooted or forensic access reads a 30-day refresh token | M |
| I | Cached PII on a lost phone | App sandbox | Room/SwiftData caches hold agreement contact phones; agent outbox holds full numbers of registered workers; not encrypted | M |
| T | Cleartext traffic | Android network config allows cleartext only to `10.0.2.2`/`localhost` | – | L |

### 4.8 Notifications (`modules/notifications`, `channels/after-commit.ts`, `providers/africastalking.ts`)

| STRIDE | Threat | Existing mitigation | Residual | R |
|---|---|---|---|---|
| S | Phishing SMS through WERK | Templates fixed in `render()` | `worker_registered` embeds the agent's own name (30 chars) and goes to **any** number an agent types | M |
| T | Duplicate sends on retry | `notification_log UNIQUE(event_key, recipient_id, template)`, claim-then-send | Fails open when `recipient_id` is NULL (job-details SMS) | M |
| I | PII to providers / logs | Masked `to` in logs; push bodies carry job title, area, pay, no phone | Bodies pass through AT/FCM/APNs | L |
| D | Provider outage breaks writes | After-commit, never throws | – | L |

---

## 5. WERK-specific abuse cases

| # | Abuse case | How it would work | What stops it today | Residual |
|---|---|---|---|---|
| 5.1 | Double assignment | Two posters' devices/channels accept into the last slot at once | Job-row lock + count in one tx; unique constraints; idempotent re-accept (`accept-applicant.ts`) | **L** |
| 5.2 | Contradictory payment record | Poster says paid, worker says not received | Role-checked declarations; append-only `payment_events`; auto `not_paid` report | **L/M**: the report opens only if `not_received` arrives *after* `marked_paid`. With offline sync the reverse order opens no dispute |
| 5.3 | OTP SMS pumping / toll fraud | Script `/auth/otp/request` across many numbers | 5/phone/15 min. **Today no OTP SMS is sent at all** (code only in `dev_code`), so no cost yet | **M** once wired: no IP/global cap. Live paths today: USSD "SMS me details" (no effective dedupe) and agent registration SMS to arbitrary numbers |
| 5.4 | Agent registers people without consent | Rogue agent types in numbers | Account starts unconfirmed; owner must confirm via USSD option 5 or OTP; "no" deletes it; `worker.registered` audited; phone masked in agent's list | **M**: consent checkbox is only a boolean the agent ticks; every registration still SMSes the victim; no per-agent rate limit; signing in by OTP silently confirms the agent's registration |
| 5.5 | Account enumeration via OTP | Compare responses for known/unknown numbers | Identical 202 and identical `OTP_INVALID` | **L** (agents can probe with `PHONE_TAKEN`) |
| 5.6 | Scraping workers' phones | Fake poster posts jobs, accepts applicants, reads `contact_phone` | Phone hidden until acceptance; posters need only OTP | **M**: no poster verification gate, no limits on jobs/acceptances |
| 5.7 | Replayed sync ops | Re-send an outbox batch | `sync_ops` stores result; one tx per op | **L** for self-replay; **M** for cross-user key reuse (4.3) |
| 5.8 | Forged USSD callbacks | Attacker POSTs to `/v1/ussd/callback` with any `phoneNumber` | Shared key, timing-safe | **H** if key is default or leaked: full impersonation of feature-phone users |
| 5.9 | ID image leakage | Steal disk, intercept link, insider browse | Encrypted at rest, 5 min `no-store` link, audited view | **M**: default storage secret, bearer link, no retention purge, unsalted ID hash |

---

## 6. Gaps and follow-ups (prioritised)

| P | Gap | Evidence | Fix |
|---|---|---|---|
| 1 | ~~Dev defaults work in production~~ **Fixed 15 Dec 2026** | Unset `NODE_ENV` is now production; `productionProblems` refuses default `USSD_CALLBACK_KEY`/`STORAGE_SECRET`, a short `JWT_SECRET` and the fake SMS provider | Done |
| 2 | USSD callback trusts `phoneNumber` behind one shared secret in a query string | `channels/ussd/routes.ts` | AT IP allowlist; rotate the key; make sure proxy logs strip the query |
| 3 | Admin = phone OTP only | `requireRole('admin')` after OTP sign-in | Second factor or allowlisted devices for admins; alert on new admin sign-in |
| 4 | ~~Idempotency keys not scoped~~ **Fixed 15 Dec 2026** | `runOnce` refuses another user's key or another operation (`409 IDEMPOTENCY_KEY_REUSED`); a rejection no longer keeps partial writes (savepoint) | Done |
| 5 | ~~No API rate limiting beyond OTP-per-phone~~ **Fixed 15 Dec 2026** | Per user/IP limit on every route, sign-in codes per IP, a daily total of codes (toll fraud), security headers (`channels/http/protection.ts`). In-memory: one instance (ADR-008) | Shared store if the API is scaled out |
| 6 | ~~OTP not delivered by SMS~~ **Fixed 15 Dec 2026**; the wrong-code attempt cap now also commits | `afterOtpRequested` sends the code after commit; `verifyOtp` returns failures so the count is stored | Still add per-IP and global daily SMS caps before launch (toll fraud) |
| 7 | Tokens not revocable | Stateless JWTs, no `jti`, refresh not rotated | Store refresh tokens (hashed) with rotation and reuse detection; sign-out revokes |
| 8 | ~~Android tokens in SharedPreferences~~ **Fixed 15 Dec 2026** | AES-GCM with an AndroidKeyStore key; old plaintext migrated on first read (`TokenCipher.kt`) | Done |
| 9 | Unsalted ID-number hash | `createHash('sha256')` | HMAC with a server-side pepper |
| 10 | Invite code guessable without limit after one OTP | `inviteMatches` not counted as an attempt | Count wrong invites against `OTP_MAX_ATTEMPTS`; per-person invites |
| 11 | SMS dedupe fails for NULL recipient; agent SMS can be abused for phishing | `notification_log` unique with nullable `recipient_id` | `NULLS NOT DISTINCT` or key on phone; cap SMS per number per day; drop free-text agent name |
| 12 | No HTTP security headers on API; no CSP on web | `app.ts` sets none (only `x-powered-by` off); `next.config.ts` has no CSP | `helmet`-style headers + HSTS at the edge; CSP on web |
| 13 | Signed file link is a bearer link | `/files/:token`, 5 min, any holder | Shorter TTL, bind to admin session or single use, audit on fetch |
| 14 | Local disk object storage, no TLS in local dev | `LocalEncryptedStore`; `app.listen` HTTP; no `trust proxy` | Private bucket + KMS in deployment; TLS at proxy, `trust proxy`, HSTS |
| 15 | Payment dispute order dependency | `recordPayment` checks only `not_received` after `marked_paid` | Also open the report when `marked_paid` follows `not_received` |

---

## 7. Privacy notes (Act 843)

| Principle | Status in code | Gap |
|---|---|---|
| Consent | ID upload requires `consent=true` and stores `consent_at`; agent registration needs a consent flag + worker confirmation; both audited | Agent-side consent is a checkbox the agent ticks; the real consent is the worker's USSD/OTP confirmation. Signing in by OTP confirms it implicitly |
| Minimisation | Area + landmark rather than GPS; ID number hashed; poster never sees applicant phone or ID; agent sees masked numbers | EXIF not stripped from ID images; Android cache holds full phones |
| Security of processing | AES-256-GCM images, scrypt OTPs, masked logs + `redact` | Default secrets; unsalted ID hash (see §6) |
| Retention | – | **Not implemented**: no purge of ID images (architecture §9 says ~90 days after review), expired `otp_codes`, `sync_ops`, or never-confirmed agent registrations |
| Data-subject rights | Profile edit (`PATCH /me`) | **No "delete my account" endpoint** in `openapi.yaml` or routes; no data export |
| Processors / transfers | Africa's Talking (third-party processor) for SMS/USSD; FCM/APNs for push (fake today) | Name them in the privacy notice; DPC registration before launch (research §8) |
```
