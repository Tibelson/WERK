---
name: module-boundary-check
description: Use before finishing any WERK backend task, to verify modules don't reach into each other's internals or tables.
---

# Module boundary check

Run all of these. Report a pass/fail line for each.

1. `cd backend && npm run lint:boundaries` (dependency-cruiser config forbids importing `modules/<x>/**` except `modules/<x>/index.ts`).
2. Cross-table SQL check. For each module, grep its `repo.ts` for table names owned by other modules:
   ```bash
   grep -nE "\b(jobs|applications|agreements)\b" backend/src/modules/{identity,tasks,payments,notifications}/repo.ts
   grep -nE "\b(users|verifications|worker_profiles|poster_profiles)\b" backend/src/modules/{jobs,tasks,payments,notifications}/repo.ts
   grep -nE "\b(completions|reports)\b" backend/src/modules/{identity,jobs,payments,notifications}/repo.ts
   ```
   Any hit is a violation unless it is inside a comment.
3. Channels contain no business rules: grep `channels/` for direct `repo` imports or SQL. There should be none.
4. No provider calls inside a transaction: in `modules/**`, look for `sms.`, `push.` or `verifier.` calls between `transaction(` and its closing block.
5. Fix violations by calling the owning module's exported function instead. Then re-run.
