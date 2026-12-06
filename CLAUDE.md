# CLAUDE.md — WERK

@AGENTS.md

## Claude-specific setup

- **Path rules** in `.claude/rules/` load automatically when you work in matching folders (backend modules, USSD, sync, android, ios, web, migrations, tests).
- **Skills** in `.claude/skills/`: use them for repeatable procedures:
  - `add-api-endpoint`: contract-first endpoint work
  - `db-migration`: adding or changing tables
  - `ussd-screen`: adding/changing a USSD menu
  - `offline-operation`: a new action that must work offline (client outbox + server)
  - `module-boundary-check`: run before finishing any backend task
  - `demo-check`: run the demo script from architecture.md §16
- **Subagents** in `.claude/agents/`:
  - `reviewer`: read-only review of a diff
  - `contract-checker`: checks that clients and backend match `openapi.yaml`

## Hooks
- **Lane guard** (`scripts/hooks/guard-lane.sh`): if the session was started with `WERK_LANE` (e.g. `WERK_LANE=android claude`), edits outside that lane's folders are blocked. If you need such a change, add it to `docs/requests.md` and continue with a stub. Lanes are listed in `docs/lanes.md`.
- **USSD length** (`scripts/hooks/ussd-length.sh`): rejects any USSD screen over 160 characters right after you write it.

## Working style
- Read the relevant `docs/*.md` section before building a feature.
- Keep changes small, with one task per commit.
- If something is ambiguous, check `docs/research.md` scope first. If it's still unclear, ask.
