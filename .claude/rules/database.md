---
paths:
  - "backend/migrations/**"
  - "backend/src/modules/**/repo.ts"
---
# Database rules

- PostgreSQL. Migrations are append-only, numbered `NNNN_description.sql`. Never edit an applied migration.
- Every table: `id uuid primary key`, `created_at timestamptz default now()`, plus `updated_at` where rows change (used by `/v1/sync/changes`).
- Money columns: `bigint` named `*_pesewas`.
- Enforce invariants in the DB too: `UNIQUE(job_id, worker_id)` on applications and `CHECK (slots > 0)`.
- ID numbers are stored as a **hash** only (`id_number_hash`). Images are stored by object key.
- Parameterised queries only. No string-built SQL.
