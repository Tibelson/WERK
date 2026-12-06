---
name: web-page
description: Use when adding or changing a page in the WERK web app (Next.js poster dashboard or admin panel). Covers data fetching, low-bandwidth budget and the admin queues.
---

# Web page

Read `.claude/rules/web.md` first. The web app is the **poster dashboard + admin panel** — not a second worker app. Workers use the mobile apps or USSD.

## Who the pages are for
| Area | Pages | User |
|---|---|---|
| Poster | Post a job, my jobs, applicants, agreement, mark paid | Mr. Mensah on a laptop or phone browser |
| Admin | ID verification queue, report/dispute queue, audit log | WERK staff |

## Order of work
1. **Server-render the first paint.** Lists and detail pages are server components reading the API; keep client components for interaction only. The dashboard must be useful on a slow connection.
2. **Types come from the contract.** Generate them from `openapi.yaml` — don't hand-write response interfaces that can drift.
3. **Mutations** post to the API and revalidate. Any write that a retry could duplicate carries an idempotency key (see rule 4 in `AGENTS.md`).
4. **Admin actions are audited.** Verifying an ID or resolving a report must write an audit entry — see the `observability` skill.

## Low-bandwidth budget
- No heavy client bundles on list pages, no chart library in the poster dashboard.
- ID images in the admin queue load **on demand** behind a click, never eagerly in a list — they're the largest payload in the product and the most sensitive.
- Paginate server-side. Match the mobile page size rather than loading every job.

## Required on every page
- Empty, loading and error states.
- Responsive from a 360px phone browser up — posters often have no laptop.
- Money via the shared formatter: integer pesewas → `GHS 80.00`.
- Keyboard-reachable actions, real `<button>`/`<a>` elements, visible focus rings, labelled form fields.
- Status never by colour alone — pair it with text.

## PWA
Offline on web is **poster drafts only** (IndexedDB outbox, replay on the `online` event). Don't build a full offline worker flow here; that's what the mobile apps are for.

## Test
Component tests for the state matrix; one end-to-end pass of post-job → accept applicant → mark paid. See the `write-tests` skill.
