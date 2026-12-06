---
paths:
  - "backend/src/modules/**"
---
# Backend module rules

- A module's public API is `modules/<name>/index.ts`. Nothing else is imported from outside the module.
- Folder layout inside a module: `index.ts` (exports), `use-cases/`, `repo.ts` (the only file with SQL for this module's tables), `types.ts`, `__tests__/`.
- Table ownership:
  - identity → users, worker_profiles, poster_profiles, verifications
  - jobs → jobs, applications, agreements
  - tasks → completions, reports
  - payments → payment fields/events
  - notifications → ratings, notification_log
- Validate inputs at the use-case boundary (zod). Throw typed domain errors (`SlotsFull`, `NotAllowed`, `NotFound`), never raw strings.
- `acceptApplicant` must run `SELECT ... FOR UPDATE` on the job row inside a transaction, then check the accepted count against `slots`.
- External providers (SMS, push, ID verification) are reached only through interfaces in `shared/providers/` and are called from background jobs, never inside a DB transaction.
