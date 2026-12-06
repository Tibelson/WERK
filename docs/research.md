# WERK — Research & Scope

> Purpose of this file: keep the project **in scope**. If a feature is not listed under "MVP (we build this)", it does not get built for the end-of-course submission. Anything new goes to the "Parking lot" first.

---

## 1. Problem statement

Short-term work in Ghana (weekend restaurant shifts, event staffing, shop help during busy seasons, moving, cleaning, errands, stocktaking) is mostly found through **word of mouth, WhatsApp groups and walking in**. That causes three problems:

1. **Workers can't find opportunities** outside their personal network.
2. **Businesses and individuals can't find reliable help quickly** when they need it.
3. **Nobody has a record.** Pay, hours and "was the work done?" are agreed verbally, so disputes are hard to settle.

WERK makes existing short-term work **easier to find, access and organise**. It does not create the jobs.

## 2. One-line definition

> A two-sided short-term work marketplace for Ghana that works on smartphones, the web, **USSD** and **offline**, with verification, clear terms, completion confirmation and problem reporting.

## 3. Users (personas)

| Persona | Device / access | Main goal | Channel(s) |
|---|---|---|---|
| **Ama, job seeker (smartphone)**: 22, Kumasi, budget Android, buys data bundles in small amounts | Low-end Android, patchy data | Find nearby paid work today | Android app (offline-first) |
| **Kojo, job seeker (feature phone)**: 35, no smartphone | Basic phone, no data | Hear about jobs and apply | **USSD + SMS** |
| **Efua, iPhone user**: student looking for event gigs | iPhone, good data | Browse and apply quickly | iOS app |
| **Mr. Mensah, chop bar owner**: needs 3 extra hands this weekend | Smartphone or laptop | Post a job and pick workers fast | Web dashboard / mobile app |
| **Abena, individual poster**: moving apartments | Smartphone | Post a one-off task | Mobile app / web |
| **Agent / assisted-registration officer** | Tablet or phone, often offline | Register people who can't self-register | Android app (agent mode, offline) |
| **Admin / moderator** | Laptop | Verify IDs, handle reports | Web admin |

## 4. Job categories (fixed list for MVP)

Restaurant assistance · Retail / shop help · Event staffing · Cleaning · Errands · Moving / loading · Packing · Stocktaking · Delivery (one category, not the focus) · Other

Using a fixed list keeps the USSD menus short and the filters simple.

## 5. Scope

### MVP (we build this)

**Accounts & trust**
- Phone number sign-up with SMS OTP
- Roles: Worker, Poster (business or individual), Agent, Admin
- Verification tiers (see architecture.md): phone verified → ID submitted → ID verified by admin
- Simple profile with skills/categories, area and a short bio

**Jobs**
- Poster creates a job with title, category, pay (GHS, per shift/hour/task), location (area + landmark, optional GhanaPost GPS address), date/time, duration, number of workers needed and requirements
- Worker browses and filters by category, area, date and pay, then applies
- Poster accepts or rejects applicants
- **Agreed terms snapshot**: when a poster accepts, the pay, time and location are frozen into an "agreement" record both sides can see

**Completion & issues**
- Both parties confirm completion (two-sided confirm)
- Either side can report a problem (no-show, non-payment, unsafe conditions, other). Reports go to an admin queue.
- Rating after completion (1–5 stars + optional comment)

**Accessibility channels**
- **USSD**: browse jobs near me, apply, check my applications, confirm completion, report a problem
- **SMS**: OTP, application accepted/rejected, job reminders, completion prompts
- **Offline (mobile)**: cached job list, queued applications/confirmations/reports that sync later
- **Assisted registration**: agent registers a worker offline, and it syncs later

**Platforms**
- Android app (primary, most users)
- iOS app (separate native UI)
- Web: poster dashboard + admin panel (responsive, low-bandwidth)

### Out of scope (do NOT build for the course)

- Holding money / escrow / wallet (needs Bank of Ghana licensing; see §8)
- Real Ghana Card (NIA) API integration (needs partnership access, so we mock it)
- In-app chat (use masked call/SMS links instead)
- Live GPS tracking of workers
- AI matching / recommendations
- Multi-language UI beyond English (design for it, don't ship it)
- Background checks, insurance, payroll, tax

### Parking lot (good ideas, later)
- Twi/Ga/Ewe/Hausa voice prompts (IVR)
- Mobile money payout through an aggregator (Paystack/Hubtel/etc.)
- Worker "reliability score" from completion history
- Repeat-hire / favourite workers
- Employer subscriptions as a business model

## 6. Key assumptions to validate

| # | Assumption | How we test it (cheap) |
|---|---|---|
| A1 | Small businesses would post on WERK instead of only asking around | 5–8 short interviews with restaurants/shops near campus or Adum |
| A2 | Feature-phone users will complete a USSD flow of ~4 screens | Paper prototype / USSD simulator test with 5 people |
| A3 | Two-sided completion confirmation is enough to reduce disputes | Ask posters and workers how disputes happen today |
| A4 | Workers trust a platform more if posters are verified too | Interview question + reaction to mock "Verified" badge |
| A5 | Agents/assisted registration is realistic (who are the agents?) | Ask: would a church, assembly office, or trade association do this? |

Record the findings in `research/findings.md` (one paragraph per interview).

## 7. Interview guide (10 minutes)

**Workers:** How did you find your last short-term job? How did you agree on pay? Was it paid as promised? What phone do you use? Do you buy data daily or weekly? Have you used USSD menus (e.g. MoMo)? What would make you trust a job posted by a stranger?

**Posters:** When did you last need extra hands? How did you find them? What went wrong? How do you pay casual workers (cash/MoMo)? Would you verify your business to get more applicants?

## 8. Constraints & regulation (to mention in the report)

- **Data protection**: Ghana's Data Protection Act, 2012 (Act 843). We collect ID images and phone numbers, so minimise data, get consent, allow deletion, and encrypt ID images at rest. A real launch would need registration with the Data Protection Commission.
- **Payments**: holding customer funds (escrow/wallet) is a regulated payment activity. For the MVP, WERK **records the agreed pay** and the parties pay each other directly (cash/MoMo). The poster marks "paid" and the worker confirms "received".
- **Labour**: WERK is a listing/coordination platform, not the employer. State this in the terms.
- **USSD/SMS**: real short codes are leased through aggregators and telcos. For the course, use an aggregator **sandbox/simulator**.

## 9. Success metrics (for demo + report)

- A worker can go from "no account" to "applied" in **< 2 minutes** on Android and **≤ 5 USSD screens**
- A poster can post a job in **< 90 seconds**
- An offline-created application syncs correctly after reconnect (0 duplicates)
- 100% of completed jobs have a two-sided confirmation or an open report

## 10. Definition of done (course)

- [ ] Backend API deployed with seed data
- [ ] Android app: browse, apply, offline queue, confirm, report
- [ ] iOS app: same core flows with an iOS-native UI
- [ ] Web: poster dashboard + admin verification/report queue
- [ ] USSD flow working in an aggregator simulator
- [ ] SMS notifications (sandbox)
- [ ] Short demo video + report referencing this file
