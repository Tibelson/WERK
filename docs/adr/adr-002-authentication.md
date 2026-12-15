# ADR-002: Authentication (phone + SMS OTP, stateless tokens)

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | Sign in with phone number + 6-digit SMS OTP; the server issues a short-lived HS256 access token (900 s) and a 30-day refresh token. No passwords, no server-side session store. |
| **Related docs** | `architecture.md` §9 (tiers) and §13 (security), `research.md` §3 (personas) and §5 (scope), `openapi.yaml` `/v1/auth/*`, `.claude/skills/auth-otp/SKILL.md`, `build-stages.md` Stage 3, ADR-001 (modular monolith) |
| **References** | RFC 7519 (JSON Web Token); RFC 6749 §1.5 and §10.4 (refresh tokens and their rotation); NIST SP 800-63B §5.1.3 (out-of-band authenticators, including the SIM-swap caveat for SMS) |

---

## 1. Context

Every WERK user has a phone number; few have an email address, and many share or reset phones often. Sign-in has to work for Ama on a budget Android with patchy data, for Efua on an iPhone, for a poster on a laptop, and, in a reduced form, for Kojo on a feature phone who never installs anything. This ADR records how users prove who they are and how the backend recognises them on each later request. Implementation: `backend/src/modules/identity/` (`index.ts`, `otp.ts`, `tokens.ts`) and `backend/src/channels/http/middleware.ts`.

## 2. Architectural drivers

1. **The phone number is the identity.** It is the one identifier shared by app, web and USSD users, and the one an agent can register on someone's behalf (`architecture.md` §8.2).
2. **Sign-in must be cheap on a bad network.** Few round trips, small payloads, and once signed in the user keeps working for weeks: offline actions sync later without a new sign-in.
3. **Nothing to remember.** No password to forget, share or reset; Ama's persona buys data in small amounts and resetting a password by SMS costs the same as signing in by SMS.
4. **A role or tier change takes effect promptly.** An admin approving an ID, or a role change, must not wait for a token to expire.
5. **No account enumeration, no plain-text secrets** (`AGENTS.md` rule 8, Act 843). A response must not reveal whether a number is registered, and codes and phone numbers are never logged in clear.
6. **Privileged roles are not self-service.** Nobody signs up as an admin; agents register other people, so becoming one is invite-only.
7. **A student team ships it in a semester** with the infrastructure it already runs: one Node process and PostgreSQL (ADR-001, ADR-005).

## 3. Option A: Phone + SMS OTP, stateless JWT access + refresh (selected)

The user enters a phone number; the server sends a 6-digit code; the code is exchanged for a token pair. The access token is a signed JWT the server verifies without a database lookup; the refresh token obtains a new pair when the access token expires.

```mermaid
sequenceDiagram
  participant P as Phone (app)
  participant API as WERK API
  participant DB as PostgreSQL
  participant SMS as SMS aggregator
  P->>API: POST /v1/auth/otp/request {phone}
  API->>DB: count codes for phone in last 15 min (limit 5)
  API->>DB: insert scrypt hash, expiry
  API-->>SMS: code (see §10: not yet wired)
  API-->>P: 202 {retry_after_seconds: 60, dev_code only outside production}
  P->>API: POST /v1/auth/otp/verify {phone, code, role?, invite_code?}
  API->>DB: newest unconsumed code; check expiry, attempts, hash
  API->>DB: consume code; create user on first sign-in
  API-->>P: {access_token (900 s), refresh_token (30 d), user}
  Note over P,API: later requests: Bearer access token, verified locally
  P->>API: POST /v1/auth/token/refresh {refresh_token}
  API->>DB: reload user (current role)
  API-->>P: new pair
```

**What is built:**
- **Code.** `randomInt(0, 1_000_000)`, zero-padded to 6 digits. Stored only as a salted **scrypt** hash in `otp_codes` (node's standard library, not argon2: argon2 is a native build that broke on a teammate's machine, and a 6-digit code's real defence is the short expiry plus the attempt cap, not the KDF; `build-stages.md` Stage 3). Compared with `timingSafeEqual`.
- **Limits.** Expiry `OTP_TTL_SECONDS` (default 300) and attempt cap `OTP_MAX_ATTEMPTS` (default 5) come from config. At most **5 code requests per phone per 15 minutes**, counted from `otp_codes` in PostgreSQL. The code is **single use**: consumed before tokens are issued.
- **No enumeration.** A wrong code and an unknown number both return `401 OTP_INVALID`. `/otp/request` returns `202` whatever the number.
- **Roles.** `role` is honoured on first sign-up only and accepts `worker | poster | agent`; **admin is never self-assignable**. `role: agent` needs `invite_code` matching `AGENT_INVITE_CODE` (demo code `WERK-AGENT-DEMO` outside production; unset in production closes agent sign-up). The invite is checked after the code is proven and **before it is consumed**, so a mistyped invite returns `403` without burning the OTP.
- **Tokens.** HS256 via `jose`, secret `JWT_SECRET` (≥ 16 characters). Claims: `sub`, `role`, `typ` (`access` or `refresh`); a refresh token is refused where an access token is expected. Access `ACCESS_TOKEN_TTL_SECONDS` = 900, refresh `REFRESH_TOKEN_TTL_SECONDS` = 30 days. **The verification tier is not in the token**; it is read from the database where it matters.
- **Authorisation.** `authenticate` verifies the signature and expiry only. `requireRole` then **reads the role from the database**, so a role change applies on the next request. Use cases that need a role (admin decisions, agent registration) also check it from the database.
- **Development.** `dev_code` is returned only when `NODE_ENV` is not `production`, so the demo runs against the aggregator sandbox.
- **USSD.** No OTP. The aggregator vouches for the SIM, so the user is identified by the `phoneNumber` in the callback, created on first apply at the `phone` tier (`identity.ussdWorker`). The callback itself is authenticated by the shared `USSD_CALLBACK_KEY`.
- **A successful OTP confirms an agent-registered account**: it proves the phone belongs to the person the agent registered.

### Walkthrough: Ama signs in on a budget Android with patchy data
1. Ama types her number. One small POST; the SMS arrives even if her data drops a moment later.
2. She types the code from the SMS. One POST returns the token pair and her profile.
3. For the next 15 minutes every request carries the access token; the server checks a signature, with no session lookup.
4. She goes into a market with no signal and applies to two jobs; they queue in the outbox (ADR-003).
5. Two hours later the network returns. The access token has expired; the client makes one refresh call, gets a new pair, and pushes the outbox. Ama never sees a sign-in screen.
6. She does not open the app for a month. The refresh token has expired, so she signs in again with a new code.

## 4. Option B: Phone + SMS OTP, server-side sessions (opaque tokens in Redis or PostgreSQL)

The sign-in step is identical. Instead of a JWT the server issues a random opaque token and stores `token → {user_id, role, expires_at}` in Redis (already in `infra/docker-compose.yml`, though unused by the backend) or in a `sessions` table. Every request looks the token up; sign-out or an admin action deletes the row and the token is dead immediately. Expiry can be sliding (extended on each use), so there is no separate refresh token.

```mermaid
sequenceDiagram
  participant P as Phone (app)
  participant API as WERK API
  participant S as Session store (Redis / sessions table)
  P->>API: request + opaque token
  API->>S: GET token
  S-->>API: {user_id, role, expires_at}
  API->>S: extend expiry (sliding)
  API-->>P: response
  Note over API,S: revoke = DELETE token, effective at once
```

### Walkthrough: same scenario
Steps 1–2 are the same. In step 3 every request costs a session-store read (and a write, for sliding expiry). In step 5 there is no refresh call: the stored session is still valid, so the outbox push goes straight through. In step 6 the session expired on the server, so Ama signs in again. If her phone is stolen, an admin can delete the session and it stops working on the next request.

**Cost:** a hard dependency on the session store for **every** authenticated request; if Redis is the store it becomes a second stateful service to run, back up and monitor, and if PostgreSQL is the store each request takes an extra query. Session rows need a clean-up job.

## 5. Option C: Password (or PIN) accounts, OTP only at sign-up and reset

The user picks a password or a 4–6 digit PIN at sign-up, verified once by SMS OTP. Later sign-ins send phone + password; the server checks a slow hash and issues tokens (as A) or a session (as B). OTP is used again only for "forgot password".

### Walkthrough: same scenario
Ama sets a PIN on first use (one OTP). Signing in on a new phone needs only the PIN, with no SMS cost. But she reuses her MoMo PIN, or forgets the PIN after a month away and needs the reset SMS anyway. A shared phone means a shared PIN. The server now needs password hashing, lockout after failed attempts, a reset flow and credential-stuffing defences.

## 6. Comparison

| Design consideration | A: OTP + stateless JWT | B: OTP + server sessions | C: Password / PIN |
|---|---|---|---|
| Something for the user to remember | Nothing | Nothing | A password or PIN (often reused) |
| SMS cost per sign-in | One SMS | One SMS | None, except sign-up and reset |
| Per-request server work | Signature check; DB read only for role-gated routes | Store read (+ write if sliding) on every request | As A or B |
| Revoking a stolen token | Not before expiry (≤ 15 min access, ≤ 30 d refresh) | Immediate | As A or B |
| Role / tier change takes effect | Next request (role and tier read from DB where enforced) | Next request | As A or B |
| Works for agent-registered and USSD users | Yes (same phone identity) | Yes | Awkward: agent would have to set someone else's PIN |
| Offline actions after a long gap | One refresh call, then sync | Sync directly while session lives | As A or B |
| Extra infrastructure | None beyond PostgreSQL | Redis or a sessions table + clean-up | None, plus lockout and reset flows |
| SIM-swap exposure | High (the SMS is the factor) | High | Lower for sign-in, high for reset |
| Effort for the team | Low | Medium | High |

## 7. Decision

WERK uses **Option A**: phone number + 6-digit SMS OTP, a 900-second HS256 access token and a 30-day refresh token, both issued by the identity module. The token carries user id and role only; role-gated routes and use cases re-read the role and tier from the database. USSD users are identified by the aggregator's phone number without an OTP.

## 8. Rationale

- **Drivers 1 and 3:** the phone number is already the identity on every channel, and nothing is left to remember or reset. Option C adds a credential that our personas would reuse or forget, and its reset path costs an SMS anyway.
- **Driver 2:** a signed token is checked without a round trip to a store, and a 30-day refresh means an outbox that waited all afternoon still syncs after one refresh call.
- **Driver 4:** the cost usually charged to stateless tokens (stale claims) is limited by keeping the tier out of the token and reading the role from the database in `requireRole`.
- **Driver 6:** the server, not the client, decides who may be an agent or admin.
- **Driver 7:** no session store to operate. Option B's immediate revocation is its real advantage, and §9 records that we gave it up.

## 9. Consequences

**Positive**
- One sign-in model for app and web; USSD uses the same phone identity.
- No password storage, reset flow or lockout logic to build or get wrong.
- Authenticated requests need no session lookup; the server holds no session state.
- A role change applies on the next role-gated request; a tier change never waits on a token.

**Negative**
- **Tokens cannot be revoked before they expire.** A stolen access token works for up to 15 minutes and a stolen refresh token for up to 30 days. Refresh does not invalidate the presented token (there is no store to record it in), so the contract's wording "the presented token is invalidated" is not yet true.
- **Every sign-in costs an SMS**, paid by WERK once a real aggregator is used.
- **SIM swap or a shared phone hands over the account.** Whoever receives the SMS (or holds the USSD session) is the user. NIST SP 800-63B treats SMS as a restricted authenticator for this reason.
- **Refresh tokens live on the device for 30 days.** Clients must store them securely and handle rotation without races: iOS uses the Keychain with a single-flight refresh; Android serialises refresh behind a mutex but currently stores tokens in app-private `SharedPreferences`, not Keystore-backed storage (marked `TODO(stage 7)` in `SessionStore.kt`).
- **One shared HMAC secret.** Anyone with `JWT_SECRET` can mint tokens for any user; rotating it signs everyone out.
- **USSD trusts the aggregator.** The `phoneNumber` field is only as trustworthy as the callback key that guards it.

## 10. Constraints & follow-up

- **Gaps found while writing this ADR.** Fixed on 15 Dec 2026 (`backend/src/channels/http/__tests__/sign-in-security.test.ts`):
  - The attempt counter used to roll back with the rejection. `verifyOtp` now *returns* a failure, the transaction commits the count, and the route raises the error. A wrong agent invite counts as an attempt too.
  - `requestOtp` did not send the code. The route now sends it by SMS after commit, through the same notifier as every other SMS; never by push, never logged.
- **Still open:**
  - Rate limiting is per phone only; the contract and the auth-otp skill also require a per-IP limit.
- `dev_code` must never appear in production. An unset `NODE_ENV` now *means* production, and in production the server refuses to start with development secrets or the fake SMS provider (tested).
- `requireRole` (or an equivalent database read in the use case) must guard every privileged operation; the role in the token is a routing hint, never an authorisation answer.
- The verification tier must never be added to the token.
- Logs carry `maskPhone(...)` only; codes are never logged.
- **Revisit this decision** if a stolen-device or account-takeover case needs immediate revocation (move refresh tokens to a stored, rotating family, or adopt Option B); if SMS cost per sign-in becomes material (consider a device-bound PIN on top of A); or if SIM-swap fraud appears in reports (step-up checks before payment-record actions).
