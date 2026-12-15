# ADR-006: Web Client (Poster Dashboard + Admin Panel)

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | A Next.js app that renders pages on its own server and calls the WERK API there, through a client generated from `openapi.yaml` (openapi-typescript + openapi-fetch). |
| **Related docs** | `architecture.md` §1 (constraints), §3 (stack), §8.3 (web offline), §13 (security); `research.md` §3 (personas), §5 (scope); `.claude/rules/web.md`; `.claude/skills/web-page/SKILL.md`; `build-stages.md` Stages 2 and 4; ADR-001 (modular monolith) |
| **References** | Next.js documentation, *Server and Client Components*. https://nextjs.org/docs/app/getting-started/server-and-client-components · openapi-fetch documentation. https://openapi-ts.dev/openapi-fetch/ |

---

## 1. Context

The web app is for two people in `research.md` §3: **Mr. Mensah**, a chop-bar owner who posts jobs and picks workers from a laptop or, often, a phone browser; and the **admin**, who reviews ID photos and settles reports on a laptop. Workers do not use the web. They have the mobile apps and USSD (`web-page` skill).

The backend is a separate Node + TypeScript service with a REST contract in `openapi.yaml` (ADR-001, ADR-005). The question here is how the web pages reach that contract and where they are rendered.

## 2. Architectural drivers

1. **A poster on 3G must get a usable page quickly.** Data is bought in small bundles (`architecture.md` §1). Budget: first-load JavaScript **under 200 KB** compressed per route; no images on list pages; no icon fonts (`rules/web.md`).
2. **Posting a job takes under 90 seconds** (`research.md` §9).
3. **The web must speak the same contract as Android, iOS and USSD.** Types come from `openapi.yaml`; nothing hand-writes a fetch type (`rules/web.md`, `AGENTS.md` "Contract-first").
4. **The web had to be built before the backend existed.** `build-stages.md` puts the web first, against a prism mock of the contract.
5. **ID photos are the most sensitive data WERK holds.** Admins see them only through short-lived signed URLs, behind a click, and they are never cached by a service worker (`rules/web.md`, `architecture.md` §13, Act 843).
6. **Tokens must not be readable by page scripts** (`auth-otp` skill), so one XSS bug cannot take over an admin account.
7. **Works on a 360 px phone browser and on a desktop**, keyboard-usable, AA contrast (`rules/web.md`).
8. **Light offline:** the app shell and a poster's job draft should survive a dropped connection (`architecture.md` §8.3).
9. **A small student team ships it in one semester**, alongside two native apps and the backend.

## 3. Scenario used for every option

Mr. Mensah runs a chop bar in **Adum, Kumasi**. On Friday evening, on his Android phone over a weak 3G signal, he posts "Weekend waiter, Sat 10am–6pm, GHS 80/shift, 2 workers". Later, an **admin** on a laptop opens the ID queue and checks a worker's Ghana Card photo before approving it.

## 4. Option A: Next.js with server rendering and a generated client (selected)

One Next.js app (App Router). **Every call to the WERK API runs on the Next.js server**: lists and detail pages are server components, and every write is a server action (`'use server'`). The browser never calls the API directly. Client components (`'use client'`) are used only where the page needs interaction: forms with inline errors, "Load more", and admin decision rows. Tokens sit in **httpOnly cookies** set by the Next server (`web/src/lib/auth/session.ts`), and the API helpers import `server-only` so they cannot be bundled into browser code.

The client is `openapi-fetch` over `web/src/lib/api/schema.d.ts`, which `npm run api:types` (openapi-typescript) generates from `openapi.yaml`. A renamed field in the contract breaks `npm run typecheck`, not the poster's page.

```mermaid
flowchart LR
  B[Phone browser<br/>HTML + ~140 KB JS] -- page request / form post --> N[Next.js server<br/>server components<br/>server actions<br/>httpOnly session cookie]
  N -- openapi-fetch<br/>types from openapi.yaml --> API[WERK REST API /v1]
  API --> CORE[Modular monolith<br/>ADR-001]
  N -. admin clicks View ID photo .-> API
  API -. short-lived signed URL .-> B
  B -- img src, Cache-Control: no-store --> S3[(Private object storage)]
```

**Walkthrough.**
1. Mr. Mensah opens `/jobs`. The Next server calls `GET /v1/jobs?fields=compact` and returns finished HTML. The list is readable before any JavaScript arrives.
2. He taps **Post a job**. The form is one client component (`JobForm`) using `useActionState`. On submit, the server action `createJob` checks the fields, turns "80" into `8000` pesewas, and calls `POST /v1/jobs`. A server field error comes back next to the field it belongs to.
3. The action redirects to the new job's page, which shows the short code (e.g. J4821) that USSD workers will use.
4. The admin opens `/admin/verifications`. The queue is server-rendered with no images. Clicking **View ID photo** calls a server action that fetches `GET /v1/admin/verifications/{id}/image` and returns a signed URL. The browser loads it as a plain `<img>`, not `next/image`, so no optimiser caches a copy. The live test checked the response: `Cache-Control: no-store`.
5. Approve or reject is a server action. The backend writes the audit entry.

**Measured (build-stages Stage 2 and 4):** first-load JS **139–148 KB compressed** on every route (heaviest `/jobs`); 44 Vitest tests; **36 Playwright tests on two projects, Desktop Chrome and Pixel 5**; 8/8 live tests against the real backend on desktop and phone. Running prism as a validating proxy found **0 contract violations** in 16 real calls.

## 5. Option B: Client-only SPA (Vite + React) calling the API from the browser

A static bundle served from a CDN. React Router handles pages; the same `openapi-fetch` client runs **in the browser** and calls `/v1/*` directly. There is no web server of our own.

```mermaid
flowchart LR
  B[Phone browser<br/>downloads JS bundle] -- first: HTML shell + JS --> CDN[Static host / CDN]
  B -- then: openapi-fetch from the browser<br/>CORS + bearer token --> API[WERK REST API /v1]
  API --> CORE[Modular monolith]
```

**Walkthrough.**
1. Mr. Mensah opens the dashboard. The phone downloads the HTML shell, then the JS bundle, then makes `GET /v1/jobs`. On 3G that is two sequential waits before he sees a job, and a blank or spinner screen until the bundle has run.
2. The job form validates in the browser and posts straight to `POST /v1/jobs`.
3. The token has to live in the browser. Either it is in `localStorage` (readable by any script, against driver 6), or the backend must issue cookies and accept cross-origin credentialed requests. That is new auth work in the backend for one client.
4. The admin's image flow is the same in principle: fetch the signed URL on click and show it. A service worker must be configured to skip it.

**Strengths.** One fewer server to run: static hosting is free and has no cold starts. Offline is natural: the app already runs entirely in the browser, so a service worker plus IndexedDB drafts is a small step. The React and typed-client code would be almost the same as Option A.

## 6. Option C: HTML rendered by the backend itself

No separate web app. The backend gets a fourth channel next to http, ussd and sync, for example `backend/src/channels/web/`. Its routes render HTML templates (e.g. EJS or Handlebars in Express) and call module use cases in-process. Forms post back to the same server.

```mermaid
flowchart LR
  B[Phone browser<br/>HTML, almost no JS] -- page request / form post --> W[channels/web<br/>templates in the backend process]
  W -- in-process call --> UC[Module use cases]
  UC --> DB[(PostgreSQL)]
```

**Walkthrough.**
1. Mr. Mensah opens `/poster/jobs`. The backend queries the jobs module and renders HTML. This is the fastest first paint of the three: no second hop, and almost no JS.
2. The job form posts back to the backend. Validation errors re-render the page server-side.
3. The admin's queue is a template; the photo link is the signed URL, fetched on click by a small script or a separate page.

**Strengths.** One deployable, the smallest payload, and no CORS or token handling in the browser (a session cookie from the same origin).

**Costs.** It never calls `openapi.yaml`, so the web stops checking the contract that the apps depend on. It could not have been built before the backend (driver 4). It puts presentation code inside the backend, next to the "no business rules in channels" rule that a template-heavy channel would test daily. Interactive pieces (load more, an inline decision that keeps its row) mean hand-written browser JS with no component model.

## 7. Comparison

| Design consideration | A: Next.js, server-rendered + generated client | B: Vite + React SPA | C: Backend templates |
|---|---|---|---|
| First paint on 3G | HTML on first response | Waits for JS bundle, then API call | HTML on first response |
| JS sent to the phone | 139–148 KB measured (budget 200 KB) | Whole app as JS; could fit the budget, but every page needs it | Near zero |
| Uses `openapi.yaml` types | Yes, generated | Yes, generated | No, in-process calls |
| Buildable before the backend (against prism) | Yes (done, Stage 2) | Yes | No |
| Where the token lives | httpOnly cookie on our Next server | Browser (localStorage) or new cookie/CORS work in the backend | Same-origin session cookie |
| ID photo handling | On click, signed URL, plain `<img>`, `no-store` | Same, plus SW exclusion | Same |
| Offline drafts (§8.3) | Needs extra client code (forms post to the server) | Easiest | Hardest |
| Deployables | Backend + Next server | Backend + static files | Backend only |
| Extra network hop per request | Yes (browser → Next → API) | No | No |
| Fit with team skills (TS/React, already used) | Good | Good | Weaker (templates + vanilla JS) |
| Keeps presentation out of the backend | Yes | Yes | No |

## 8. Decision

Build the web client as a **Next.js app (App Router) that renders on its own server**, reads and writes through **server components and server actions**, keeps tokens in **httpOnly cookies**, and talks to the backend only through **`openapi-fetch` over types generated from `openapi.yaml`**. Client components are used for interaction only. The same app serves the poster dashboard (`app/(poster)`) and the admin panel (`app/admin`).

## 9. Rationale

- **Driver 1 (3G first paint).** Option A and Option C both send HTML first; Option B makes a poster on 3G wait for a bundle and then an API call. The measured 139–148 KB stays under the 200 KB budget with Tailwind 4, which adds no runtime JS.
- **Drivers 3 and 4 (contract).** A and B use generated types; C does not. A was built and tested end to end against the prism mock before the backend existed, then switched to the real backend with zero contract violations found.
- **Driver 6 (tokens).** Because only the Next server calls the API, the token never needs to be in browser storage, and the backend needs no CORS or cookie mode. B would need one or the other.
- **Driver 5 (ID photos).** All options can do click-to-load. A does it with a server action that returns the URL and a plain `<img>`, and the queue itself never includes the image.
- **Driver 9 (team).** The team already writes TypeScript and React for the backend and tests. C would add a templating style used nowhere else; B and A are equal here.

Option B was the close second. It loses on first paint and on where the token lives, and its offline advantage concerns only drafts, which are a small part of the web's job.

## 10. Consequences

**Positive**
- Lists and detail pages arrive as HTML and are readable before JavaScript runs; writes go through server actions, so validation and API errors are handled in one place on the server.
- Contract drift shows up as a type error. `npm run api:types` is the only place request and response shapes come from.
- No token in `localStorage`; the API helpers cannot be imported into browser code (`server-only`).
- One app covers posters and admins, on desktop and phone, with one Playwright suite running both viewports.

**Negative**
- **A second server to run.** The Next server is a deployable process next to the backend, with its own hosting, logs and cold starts. ADR-001's "one deployable" applies to the backend only.
- **An extra hop.** Every page and action goes browser → Next server → API. If both are hosted in the same region, this adds little; if not, the poster waits for it.
- **The Next server holds user tokens.** It is a backend-for-frontend and must be treated as part of the security boundary.
- **Offline is harder than in an SPA.** Writes are server actions, so an offline draft needs separate client code (IndexedDB, replay on `online`) next to them.
- **Framework churn.** Next 16 changed conventions (`web/AGENTS.md` warns about this), and TypeScript is pinned to 5.9 because `openapi-typescript` and `eslint-config-next` require it (`build-stages.md` Stage 0).
- **Token refresh (built 15 Dec 2026).** A 401 triggers one refresh per request: server actions refresh in place; a page render redirects through `/auth/refresh`, which sets the rotated cookies and returns. A refused refresh clears both cookies and goes to sign-in.

## 11. Constraints & follow-up

- API calls stay on the server. A client component that needs data calls a server action; it never imports `lib/api/server.ts` or creates a client with a token.
- Regenerate `schema.d.ts` after every contract change; `typecheck` must pass before merge.
- First-load JS is measured per route before each demo build. Over 200 KB fails the build stage, as in Stage 2.
- Playwright runs on both the desktop and phone projects. A test that passes on one and fails on the other is a bug (Stage 4 found one).
- ID photos: click-to-load only, plain `<img>`, never through `next/image`. **When the service worker is added, it must exclude signed-URL requests and every `/admin` route from its caches.**
- **PWA (built 15 Dec 2026).** Manifest, a hand-written service worker that caches only the app shell and static assets (never API data, page HTML, `/files/*`, `/admin/*` or anything `no-store`/`private`), an offline page, and Post-a-job drafts in localStorage. Drafts are not auto-posted on reconnect; the form restores them. First-load JS 172–178 KB gzipped.
- **Revisit** if the Next server becomes the slowest hop for posters, or if offline drafting on the web turns out to matter more than first paint. That would favour Option B. Also revisit if the backend has to be deployed anyway on a host that cannot also run a Node web server.
