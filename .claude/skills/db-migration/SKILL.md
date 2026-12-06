---
name: db-migration
description: Use when creating or altering WERK database tables, columns, indexes or constraints.
---

# Database migration

1. Check `echo $WERK_LANE`. If a lane is set, write the needed change in `docs/requests.md` and stop. Migrations are made in a session without a lane.
2. Check `docs/architecture.md` §4 to see if the table/column is already planned. Keep names consistent with it.
3. Create `backend/migrations/NNNN_<description>.sql`, using the next number. Never edit an applied migration.
4. Follow `.claude/rules/database.md`: uuid ids, timestamps, `*_pesewas` bigint, and DB-level constraints for invariants.
5. Add indexes for the queries the feature needs (e.g. `jobs(area, category, starts_at)` for browsing).
6. Update `docs/architecture.md` §4 so the doc matches.
7. Update seed data in `infra/seed/` if the core demo flow needs it.
8. Run migrations against a fresh DB (`docker compose down -v && up`) and run all tests.
9. If this came from `docs/requests.md`, move the entry to **Done**.
