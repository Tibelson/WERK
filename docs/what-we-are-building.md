# WERK: what we are building

> **WERK — Work · Earn · Grow.** A short-term work marketplace for Ghana that works on an Android phone, an iPhone, a web browser, a basic feature phone (USSD and SMS) and with no signal at all (offline), and keeps a fair record of every job from the offer to the pay.

This page is the long description: the problem, who it is for, what each person can do, how it works underneath, and where it stands today. The detail behind each part is linked.

---

## 1. The problem

Short-term work in Ghana runs on word of mouth, WhatsApp groups and walking in. Examples are a waiter for a Saturday wedding, three extra hands at a chop bar for the weekend, a stock count before Christmas, or help moving a flat. That leaves three gaps:

1. **Workers can't find work** outside the people they already know.
2. **Businesses and households can't find help fast** when they need it this weekend, not next month.
3. **Nobody keeps a record.** Pay, hours and "was the work actually done?" are agreed by voice, so when something goes wrong it is one person's word against another's.

WERK does not create jobs. It makes the work that already exists easier to **find**, **agree** and **settle**. ([research.md](research.md))

## 2. Who it is for

| Person | Their phone and situation | How they use WERK |
|---|---|---|
| **Ama**, 22, Kumasi, looking for work today | Cheap Android, buys data in small bundles, signal comes and goes | Android app, which works offline |
| **Kojo**, 35, no smartphone | Basic feature phone, no data | Dials a USSD code (`*384*123#`) and gets SMS |
| **Efua**, student, event gigs | iPhone, good data | iPhone app |
| **Mr. Mensah**, chop bar owner in Adum | Smartphone or laptop | Web dashboard or the app's poster side |
| **Abena**, moving flats | Smartphone | Posts a one-off task |
| **A field agent** (church, assembly or trade association) | Android phone, often offline | Registers people who can't register themselves |
| **WERK admin** | Laptop | Checks ID documents and settles reported problems |

## 3. What each person can do

### Find and take work (worker)
- **Sign in with a phone number** and a 6-digit SMS code. There are no passwords to forget on a shared phone.
- **Browse** open jobs that haven't started yet. The list can be filtered by category, area, start date and pay, and searched. Every job shows the pay, when it starts, where it is, how many places are left, and a short **job code** such as `J2529`.
- **Apply**, even with no signal. The app shows "Waiting to send" and sends the application when the phone reconnects, **exactly once**.
- **My work** has three tabs: Applied, Upcoming and Completed. An accepted job shows the **agreed terms**, frozen at the moment of acceptance: pay, time and place. It also has a call button to reach the poster.
- **Confirm the job is done**, say whether **you were paid**, **report a problem** (no-show, not paid, unsafe, other) and **rate** the poster.
- **Verify your ID** with a Ghana Card, voter ID or passport photo, so you can take jobs that require it.
- **Delete your account** at any time.

### Hire help (poster)
- **Post a job** in about a minute: title, category, pay (GHS, per hour, shift or task), area and landmark, start time, duration, how many workers, and whether they must be ID-verified.
- **See applicants** with their ratings and verification, then **accept or decline**. A job can **never** take more workers than it has places, even if the poster double-taps or two phones accept at the same moment.
- **Confirm the work is done**, **mark the pay as sent**, **rate** the worker, or **report a problem**.

### Without a smartphone (USSD and SMS)
Kojo dials the WERK code and gets numbered menus of 160 characters or less, at most 5 screens per task:

1. **Find work** by area, or type a job code directly.
2. **My applications.**
3. **Confirm job done**, then "Were you paid?"
4. **Report a problem.**
5. **My account.**

He gets an SMS when he is accepted, and when a report he made is resolved. His account is created the first time he applies; viewing the menus doesn't create one.

### Agents
An agent registers a worker who has no smartphone, offline, with the worker's consent. The worker gets an SMS and must confirm it is really them, by signing in or answering on USSD, before the account can be used. Agents can't sign up without an **invite code**, and every registration is logged.

### Admins
On the web admin panel they **review ID submissions** (the photo opens through a link that expires in minutes and is logged every time) and **resolve reported problems**.

## 4. The rules that make it trustworthy

| Rule | Why |
|---|---|
| **Accepting is one database transaction with a slot check** | Nobody is told "you got the job" for a place that doesn't exist |
| **Every offline action carries its own ID** and is recorded once | A retry on a bad connection never creates a second application, report or payment record |
| **The server wins conflicts** | If the job filled while Ama was offline, her queued application comes back "This job was filled" |
| **Two-sided completion** | A job is complete only when both sides confirm |
| **Payment contradictions open a dispute by themselves** | Poster says "paid" and worker says "not received": a `not_paid` report lands in the admin queue without anyone needing to complain |
| **WERK never holds or moves money** | It records the agreed pay and what each side says. Moving money would need a Bank of Ghana licence ([ADR-004](adr/adr-004-payments-record-only.md)) |
| **Same rules on every channel** | App, web, USSD and offline sync all call the same business code |
| **Privacy by default** | Phone numbers, ID numbers and sign-in codes are never logged in plain text. ID numbers are stored only as a hash, and ID photos are encrypted. Account deletion erases personal data (Data Protection Act 2012, Act 843) |

## 5. How it is built

```mermaid
flowchart LR
  subgraph People
    A[Android app<br/>Kotlin + Compose]
    I[iPhone app<br/>SwiftUI]
    W[Web dashboard + admin<br/>Next.js]
    F[Feature phone]
  end
  AT[Africa's Talking<br/>USSD + SMS]
  subgraph Backend [One backend: Node.js + TypeScript]
    CH[Channels: HTTP · sync · USSD<br/>translate only]
    M[Modules: identity · jobs · tasks · payments · notifications<br/>all the business rules]
  end
  DB[(PostgreSQL)]
  S[(Encrypted ID images)]
  A & I -->|HTTPS /v1 + offline sync| CH
  W -->|server-side calls| CH
  F --> AT -->|USSD callback| CH
  CH --> M --> DB
  M --> S
  M -->|SMS after commit| AT
```

- **One backend, a modular monolith** ([ADR-001](adr/adr-001-backend-architecture.md)). Five business modules each own their own tables and talk only through each other's public functions, and a boundary check enforces it. Channels (HTTP, offline sync, USSD) hold no business rules. One language, Node.js + TypeScript ([ADR-005](adr/adr-005-backend-implementation-language.md)), and one PostgreSQL database.
- **The API contract comes first.** [`openapi.yaml`](../openapi.yaml) defines every endpoint, field and error code. Clients are built against it, and the web client's types are generated from it.
- **Offline-first phones** ([ADR-003](adr/adr-003-offline-sync-and-idempotency.md)). The apps keep their own database (Room on Android, SwiftData on iOS). Actions go into an outbox, are pushed in batches to `POST /v1/sync`, and changes come back from `GET /v1/sync/changes`.
- **Two native apps, not one cross-platform app** ([ADR-007](adr/adr-007-mobile-clients.md)). Android stays tiny for cheap phones (about 2 MB) and iOS feels like iOS.
- **The web app** ([ADR-006](adr/adr-006-web-client.md)) calls the API from its server, keeps first-load JavaScript well under 200 KB, and installs as a light offline web app.
- **Sign-in** ([ADR-002](adr/adr-002-authentication.md)) uses a phone number and SMS code. Short-lived tokens are refreshed in the background.
- **One brand** on every screen ([design-system.md](design-system.md)): dark ink background, a copper accent, the W mark and the WERK wordmark. Controls stay native to each platform.

## 6. Running it

| | Choice | Cost (prices read 15 Dec 2026) |
|---|---|---|
| Hosting | Render, Frankfurt: API, web app, Postgres, 1 GB disk ([ADR-008](adr/adr-008-hosting-and-cost.md)) | ≈ GHS 241 / month |
| SMS | Africa's Talking, GHS 0.053 per message | ≈ GHS 212 / month for a pilot |
| USSD | Shared code, GHS 900 / month + GHS 0.03 per session | ≈ GHS 960 / month |
| **Pilot total** | 500 app workers, 200 USSD workers, 50 posters in Kumasi | **≈ GHS 1,413 / month (≈ $119)** |
| Course demo | Free tiers and the aggregator sandbox | GHS 0 |

The USSD code is the biggest cost, about 64% of the total. Hosting is about 17%.

## 7. Where it stands

**Built and tested:**
- the backend (118 automated tests against a real database);
- Android, iPhone and web apps covering every flow above;
- the USSD menu;
- demo seed data.

**Demonstrated:**
- the five-minute demo script in [architecture.md §16](architecture.md) passes end to end (`scripts/demo/demo-check.ts`);
- a job posted on the web appears on the iPhone ([milestones](milestones/README.md)).

**Design reviews:** milestones 2–5 are documented in [docs/milestones/README.md](milestones/README.md). That covers two architectures compared, eight decision records, the API contract, a threat model, the mobile and offline decisions, and a final technology, hosting and cost decision.

**Still needs a real-world step, not more code:**
- an Africa's Talking sandbox account, to try USSD in their simulator and send real SMS;
- a Firebase project and a paid Apple developer account for real push notifications. Until then a stand-in records what would be sent;
- choosing the moment to deploy to Render.

**Deliberately not built** (out of scope, [research.md §5](research.md)): holding or moving money, real Ghana Card (NIA) checks, in-app chat, live GPS tracking, AI matching, languages other than English.
