# Running and releasing WERK

This guide covers the repository as of 2026-12-09. The app is not deployed by
these instructions. Use fake providers first; an account at a hosting or SMS
provider is not needed for local development.

## Local setup

1. Install Node **24.18 or newer** (the current mock/test dependencies require
   it), npm, and PostgreSQL 16. Docker Compose is an alternative for PostgreSQL.
2. From the repository root, run `npm ci`.
3. Create separate `werk` and `werk_test` databases. Tests erase their data;
   never point `DATABASE_URL` at a database you want to keep when running tests.
4. Copy `.env.example` to `.env` and set the connection string. The backend does
   not automatically load this file; use Node's `--env-file` option below, or
   provide the variables through your shell/hosting service.

```sh
npm run be:build
node --env-file=.env backend/dist/platform/db/migrate.js up
node --env-file=.env --import tsx infra/seed/seed.ts
node --env-file=.env backend/dist/main.js
```

The backend listens on port 3001 by default; `GET /health` returns `status: ok`.
Use a persistent `STORAGE_DIR` for the encrypted ID photos. Keep its
`STORAGE_SECRET` unchanged or existing photos become unreadable.

In a second terminal, set `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3001` and
run `npm run web:dev`. In PowerShell, set an environment variable with
`$env:NEXT_PUBLIC_API_BASE_URL='http://127.0.0.1:3001'`. The web app is at
`http://localhost:3000`. With development mode and fake SMS, the sign-in page
shows a development code. Never use real personal data for a demo.

## Verify changes

Set `DATABASE_URL` to **werk_test** and run:

```sh
npm run verify
npm run be:build
```

The backend's tests run migrations themselves, use real PostgreSQL and fake
providers, and run serially. The default worker mode now also works on Windows.

For browser tests, set `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4010`, then:

```sh
npm run web:build
npx playwright install chromium
npm run mock
```

Leave the mock running and, from another terminal, run:

```sh
npm run test:e2e -w web -- poster-flow.spec.ts admin-flow.spec.ts
```

The web build must use the same API URL as the test. Next inlines
`NEXT_PUBLIC_*` variables at build time. The workflow in
`.github/workflows/verify.yml` performs contract generation checks, lint,
typechecking, unit/integration tests, builds and browser flows for pushes/PRs.
Live browser tests require their separate real-backend setup; they are not
substituted by the mock flows.

## Scheduled reminders

Set `SCHEDULER_ENABLED=true` to enable the background loop. It runs once on
startup, then every `SCHEDULER_INTERVAL_MS` (default 60000). Keep
`SMS_PROVIDER=fake` while developing.

- An accepted worker receives one reminder in the two hours before the frozen
  agreement's start. A late/restarted server can catch up only before the start.
- Forty-eight hours after the recorded end, each unconfirmed side receives one
  completion prompt. Workers can act using USSD option 3; posters use web/app.
- Unknown durations are skipped; the scheduler does not invent an end time.
- Cancelled jobs, confirmed recipients and agreements with open reports are
  suppressed. Pending agent registrations are not messaged.
- Five delivery attempts maximum, with 1/2/4/8-minute backoff. Completion prompts
  expire seven days after the end. No network call runs inside a DB transaction.
- Queue and audit outcome: `scheduled_notifications` and `notification_log`.
  These tables store references and safe failure codes, not phone numbers,
  SMS bodies, OTPs or raw provider errors.

Unique queue keys prevent normal repeat sends; expiring claims protect
concurrent workers and recover after a crash. A provider accepting an SMS just
before the process crashes (or losing its acknowledgement) can still cause a
duplicate on retry: the provider interface does not offer an idempotency key.
Do not describe this as exactly-once delivery. A tick scans candidates in
100-row pages and sends at most 100 messages; monitor queue lag before scaling.
Scheduled notifications currently use SMS. Push-first delivery/read-receipt
fallback and the seven-day admin escalation remain separate work.

## Sign-in behavior

Codes are hashed in PostgreSQL and delivered by an awaited, bounded task after
commit. Plaintext codes exist only in memory and the outgoing SMS. A provider
failure is retried once, then the challenge is invalidated and the client gets
`503 SMS_UNAVAILABLE`. Requesting another code consumes earlier challenges.

Five wrong attempts exhaust a challenge. Phone-level database locks protect
both request throttling and one-use verification across instances. IP buckets
use a keyed hash, expire after 15 minutes, and allow 30 requests by default
(`OTP_IP_MAX_REQUESTS`). Refresh tokens have unique JWT ids; successful refresh
atomically consumes the old token's hash. A replay is 401.

`TRUST_PROXY_HOPS=0` is the safe local default. For a deployment, configure the
actual fixed proxy topology and prevent direct access around those proxies.
Do not blindly trust client-supplied forwarding headers. Web server actions
call the API from the web server, so that server currently shares one IP bucket;
per-browser throttling at the trusted web edge must be configured before a
public launch. Do not increase the limit just to hide abuse.

## Accounts and decisions still needed

| Item | Why it is needed | Work possible without it |
|---|---|---|
| Africa's Talking sandbox app, API key and USSD service code | Verify real simulator delivery and callback flows | Fake-provider integration tests |
| Hosting destination for Node web/backend, PostgreSQL and private persistent storage | Make the app reachable by users | Local builds and smoke tests |
| Firebase project | Android push delivery | Device registration and fake push tests |
| Apple Developer account and a Mac/Xcode runner | APNs, iOS builds/signing and TestFlight | Backend work and source review on Windows |
| Android SDK/emulator or Android build runner | Rebuild and exercise the mobile client | Backend/web work |

Share account/setup status first. Put credentials in the hosting provider's
secret settings or a local gitignored environment file, never in chat or Git.

Before deployment: set `NODE_ENV=production`, use independently generated
JWT/storage/callback secrets, configure HTTPS, restrict trusted proxies, back up
PostgreSQL and private storage, and configure real providers. Set the public API
URL **before** building the web app; run `npm run be:build` then
`npm run start -w backend`, and `npm run web:build` then `npm run start -w web`.
These are two long-running Node services; the backend scheduler needs an
always-running process. Complete the outstanding privacy/mobile/integration
items in `build-stages.md` before calling the app ready for public launch.
