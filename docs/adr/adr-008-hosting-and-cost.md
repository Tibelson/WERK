# ADR-008: Hosting, Deployment and Running Cost

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | Render (Frankfurt): one Docker web service for the backend, one Node web service for the web app, Render Postgres Basic, and a 1 GB persistent disk for ID images. No Redis. Africa's Talking for SMS and a shared USSD code. |
| **Related docs** | `adr-001-backend-architecture.md` (one deployable), `adr-005-backend-implementation-language.md` (one runtime), `adr-006-web-client.md`, `adr-007-mobile-clients.md`, `architecture.md` §3, `threat-model.md` |
| **References** | Prices read on 15 Dec 2026 from: render.com/pricing and Render's July 2026 cost article; docs.fly.io/about/pricing; railway.com/pricing; africastalking.com/pricing (Ghana tab). Exchange rate: 1 USD ≈ GHS 11.9 (xe.com 11.85, Wise 11.91, Dec 2026). |

---

## 1. Context

The architecture is fixed after this milestone, so where it runs and what it costs each month has to be decided now. ADR-001 chose one deployable backend and ADR-005 one runtime (Node.js). The backend runs its own migrations at boot (`backend/src/main.ts`) and needs only PostgreSQL. Session state for USSD lives in the request path itself (`architecture.md` §7), and OTP codes and rate limits are stored in Postgres (`modules/identity`). **Nothing in `backend/src` uses Redis**, although `architecture.md` §3 and `infra/docker-compose.yml` still list it.

## 2. Architectural drivers

1. **Little operations work.** A student team can't run servers, patch operating systems or do manual backups.
2. **Low latency from Ghana.** Most users are on 3G or patchy 4G in Kumasi and Accra. Every round trip counts, especially for USSD, where the aggregator times a session out.
3. **One region, one database.** ADR-001's slot guarantee relies on a single PostgreSQL transaction. A multi-region setup would break that, or need a design we haven't made.
4. **Persistent private storage for ID images**, encrypted at rest (`platform/providers/local-store.ts`), never public.
5. **Predictable monthly cost in cedis**, small enough for a pilot, with the cost driven by real usage (SMS, USSD) rather than idle servers.
6. **Same artefact everywhere.** What runs in tests runs in production: Node 22, Postgres 16, the same migrations.

## 3. Option A: Render (selected)

```mermaid
flowchart LR
  subgraph Phones
    A[Android app]
    I[iOS app]
  end
  B[Browser - poster / admin]
  F[Feature phone]
  AT[Africa's Talking<br/>USSD + SMS]
  subgraph Render Frankfurt
    W[werk-web<br/>Next.js service]
    API[werk-api<br/>Node + Express]
    D[(1 GB disk<br/>ID images, AES-256-GCM)]
    PG[(Render Postgres<br/>Basic)]
  end
  A & I -->|HTTPS /v1| API
  B -->|HTTPS| W -->|server-side /v1| API
  F --> AT -->|POST /v1/ussd/callback| API
  API -->|SMS| AT
  API --- PG
  API --- D
```

**How it runs:** two web services from the one repository (the backend and the web app), a managed Postgres instance and a disk attached to the API. A deploy is a push to `main`, and migrations run when the new instance starts.

**Walkthrough** (a chop bar in Adum posts a weekend waiter job, a USSD worker applies). The poster's browser talks to `werk-web` in Frankfurt, which calls `werk-api` over Render's private network. The job row is written to Postgres. The worker dials `*384*123#`, Africa's Talking calls `/v1/ussd/callback`, and the same `applyToJob` use case runs. When the poster accepts, an SMS goes out through Africa's Talking after the transaction commits.

**Cost:** a Starter web service is $7/month. A Starter web service plus a Basic-256 MB Postgres comes to about $13/month (Render, July 2026). Disk is about $0.25 per GB per month.

## 4. Option B: Fly.io

Machines run in a chosen region; Johannesburg (`jnb`) is closest to Ghana on the map. The smallest always-on machine is $2.19/month (256 MB) or $3.69 (512 MB). Managed Postgres starts at $4/month on the Developer plan, then jumps to $38 on Basic. A $5/month free allowance covers a hobby app.

```mermaid
flowchart LR
  P[Phones and browsers] --> E[Fly edge] --> M1[werk-api machine<br/>+ volume]
  E --> M2[werk-web machine]
  M1 --- MPG[(Managed Postgres<br/>Developer plan)]
```

Same walkthrough: identical code paths. The difference is operational. We would manage machine sizing, volumes and a `fly.toml`, and the cheap Postgres plan has no high availability. Moving to a production-grade database means the jump from $4 to $38.

## 5. Option C: Railway

Usage-based billing. The Hobby plan is $5/month and includes $5 of usage, and the Postgres template deploys in one step. The bill follows CPU and memory actually used, so it's cheap at idle but less predictable under load. The regions on offer don't include Africa.

## 6. Comparison

| Consideration | A: Render | B: Fly.io | C: Railway |
|---|---|---|---|
| Operations work for a student team | Lowest: dashboard, push to deploy, managed Postgres | Medium: `fly.toml`, machines, volumes | Low |
| Closest region to Ghana | Frankfurt | Johannesburg (but traffic from Ghana often routes via Europe; measure before relying on it) | US / Europe / Asia |
| Pilot hosting cost / month | about $20 (API $7 + web $7 + Postgres ~$6 + disk) | about $12–15 (two small machines + $4 Postgres) | $5 minimum + usage, roughly $10–20 |
| Postgres upgrade path | Clear tiers | $4 → $38 cliff | Usage-based |
| Persistent disk for ID images | Yes | Yes (volumes) | Yes (volumes up to 5 GB on Hobby) |
| Free option for the course demo | Free web services sleep; free Postgres expires after 30–90 days | $5/month allowance | One-off $5 trial credit |
| Predictability of the bill | High (fixed plans) | High | Medium (usage) |

## 7. Decision

**Render, Frankfurt region:** `werk-api` (Docker or Node web service, Starter), `werk-web` (Node web service, Starter), Render Postgres Basic, and a 1 GB disk on `werk-api` mounted at `STORAGE_DIR`. **No Redis**: nothing uses it, and removing it removes a paid service and a failure point. Africa's Talking provides SMS and a shared USSD code.

For the course demo we run the same services on Render's free tier (the services sleep and wake on the first request) with Africa's Talking's free sandbox. That costs nothing and needs no deployment code that differs from the pilot.

## 8. Rationale

- **Driver 1 (operations work) decides it.** Fly.io is cheaper by a few dollars a month, but Render is the platform the team can operate without learning machine and volume management. A few dollars is small next to the USSD fee (§10).
- **Driver 3 (one database):** all three run one Postgres in one region. Nothing here needs multi-region, so the cheaper multi-region story of Fly.io buys us nothing.
- **Driver 2 (latency from Ghana):** Frankfurt is a predictable route from West African networks. Johannesburg looks closer on a map, but Ghanaian traffic often goes through Europe first. We will measure from Kumasi during the pilot and revisit if p95 latency is poor.
- **Driver 5 (cost):** hosting is under 20% of the monthly bill. The cost that matters is USSD and SMS, and that comes from the aggregator, not the host.

## 9. Consequences

**Positive**
- Push-to-deploy from `main`; migrations run at boot, so the schema always matches the code.
- Managed Postgres with backups on paid plans; no database administration.
- One fewer service than `architecture.md` planned (no Redis).

**Negative**
- **One region, one API instance: a single point of failure.** ADR-001 already accepted this. An outage of Render Frankfurt takes WERK down; the mobile apps keep working offline and their outboxes sync afterwards, and USSD users get an error until it is back.
- **ID images on one disk** are not replicated. A lost disk loses images (the verification rows survive). Acceptable for the pilot; move to object storage (S3-compatible) before scale.
- **Free tier for the demo sleeps**: the first request after idle takes several seconds, and a USSD session can time out on that first call. Wake the service before a live demo.
- **Vendor lock-in is low but not zero**: the services are plain Node and Postgres, but the deploy configuration is Render-specific.

## 10. Cost estimate

**Assumptions for a pilot in Kumasi:**
- **Users:** 500 app workers, 200 USSD workers and 50 posters.
- **SMS:** about 6 per app worker per month (OTP sign-ins and job notifications). USSD workers get about 4 each. Posters get about 4 each.
- **USSD:** about 10 sessions per USSD worker per month.

1 USD = GHS 11.9.

| Item | Unit price (Dec 2026) | Quantity / month | Monthly cost |
|---|---|---|---|
| Render web service, API (Starter) | $7 | 1 | $7.00 |
| Render web service, web app (Starter) | $7 | 1 | $7.00 |
| Render Postgres (Basic 256 MB) | ≈ $6 | 1 | $6.00 |
| Persistent disk | ≈ $0.25 / GB | 1 GB | $0.25 |
| **Hosting subtotal** | | | **$20.25 ≈ GHS 241** |
| SMS, Ghana (MTN, Telecel, AirtelTigo) | GHS 0.053 | 3,000 + 800 + 200 = 4,000 | GHS 212 |
| USSD shared code, monthly maintenance | GHS 900 | 1 | GHS 900 |
| USSD sessions | GHS 0.03 | 2,000 | GHS 60 |
| Push (FCM, APNs) | free | | GHS 0 |
| **Total per month** | | | **≈ GHS 1,413 (≈ $119)** |

**One-off and yearly costs:**

| Item | Cost |
|---|---|
| Google Play developer registration | $25 once (≈ GHS 298) |
| Apple Developer Program, needed for TestFlight and push | $99 per year (≈ GHS 1,178/year) |
| USSD session deposit (Africa's Talking) | $100 once, used up by session charges |
| Dedicated USSD code instead of shared, if ever needed | GHS 3,500–4,500 set-up per network, GHS 3,500–4,000/month per network, plus a regulator fee of GHS 500–2,100/year |

**Course demo:** GHS 0/month on Render's free services and the Africa's Talking sandbox. Neither the Apple nor the Google fee is needed for the simulator or emulator.

**What the numbers say:**
- **USSD dominates.** The shared code is about 64% of the monthly bill, and hosting about 17%.
- **SMS grows with users;** halving OTP sign-ins with longer refresh tokens is the cheapest saving available.
- **A dedicated USSD code** (with no `*384*…*` prefix) would cost about GHS 11,000/month across three networks. That is not justified at pilot scale.

## 11. Constraints & follow-up

- Production is the default (`NODE_ENV` unset means production, and the server refuses to start with development secrets or the fake SMS provider). Set `JWT_SECRET`, `STORAGE_SECRET`, `USSD_CALLBACK_KEY` and `AGENT_INVITE_CODE` as Render secrets. Never commit them.
- Set `SMS_PROVIDER=africastalking`, with `AT_USERNAME` (the production username, not `sandbox`) and `AT_API_KEY`.
- Mount the disk at `STORAGE_DIR` so ID images survive restarts.
- Remove Redis from `architecture.md` §3 and `infra/docker-compose.yml` (done in this change for the doc; the compose file keeps it until nothing local needs it).
- **Revisit if:**
  - p95 API latency from Kumasi is above 800 ms;
  - the pilot grows past one Starter instance (then: Standard plan, and object storage for images);
  - a Ghana or West Africa region becomes available on a managed platform.
- Re-read the prices before buying anything. Every figure above was read on 15 Dec 2026 and will change.
