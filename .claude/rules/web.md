---
paths:
  - "web/**"
---
# Web rules

- Next.js + TypeScript. The poster dashboard is under `/app/(poster)` and the admin under `/app/admin`.
- Low-bandwidth: first load JS < 200 KB, no icon fonts, system font stack, no images on list pages.
- PWA: service worker caches the app shell + last-viewed jobs. Offline job drafts go in IndexedDB.
- Generate the API client from `openapi.yaml`. Don't hand-write fetch types.
- Admin views of ID images use short-lived signed URLs only. Never cache them in the service worker.
- Forms validate on the client **and** rely on server validation. Show server errors inline.
- Accessible: labels on every input, keyboard-usable tables, colour contrast AA.
