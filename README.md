# WERK

Short-term work marketplace for Ghana: Android · iOS · Web · USSD/SMS · Offline.

## Start here
- **Run and verify the current app:** `docs/run-and-release.md` (Node 24.18+, local setup, checks and release prerequisites)
- **Current progress and remaining work:** `docs/build-stages.md`
- **Humans:** `docs/research.md` (scope) → `docs/architecture.md` (design) → `docs/adr/` (decisions)
- **AI coding tools:** `AGENTS.md` (all tools), `CLAUDE.md` (Claude Code)
- **Focused sessions:** `docs/lanes.md`, e.g. `WERK_LANE=android claude`

## Layout
```
AGENTS.md            cross-tool instructions
CLAUDE.md            Claude Code entry point (imports AGENTS.md)
.claude/
  settings.json      permissions + hooks (lane guard, USSD length check)
  rules/             path-scoped rules: backend, ussd/sms, sync, database, testing, android, ios, web
  skills/            add-api-endpoint, db-migration, ussd-screen, offline-operation,
                     module-boundary-check, demo-check
  agents/            reviewer, contract-checker (read-only)
scripts/hooks/       guard-lane.sh, ussd-length.sh
docs/                research, architecture, android, apple, adr/, lanes.md, requests.md
backend/             Node + TS modular monolith (modules/, channels/, shared/, migrations/)
web/  android/  ios/  infra/
```

## First session (no lane)
1. Write `openapi.yaml` from `docs/architecture.md` §6.
2. Write `backend/migrations/0001_init.sql` from §4 (use the `db-migration` skill).
3. Add seed data in `infra/seed/`, `infra/docker-compose.yml` (postgres, redis) and a Prism mock on :4010.
4. Set up the backend skeleton: module `index.ts` signatures from ADR-001 §7, and `npm run lint:boundaries`.

After that, work one area at a time with a lane.

Hooks need `jq` installed.
