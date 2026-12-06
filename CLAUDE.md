# CLAUDE.md — WERK

@AGENTS.md

## Claude-specific setup

- **Path rules** in `.claude/rules/` load automatically when you work in matching folders (backend modules, USSD, sync, android, ios, web, migrations, tests).
- **Skills** in `.claude/skills/`: use them for repeatable procedures.

  **Backend & architecture**
  - `add-api-endpoint`: contract-first endpoint work
  - `module-use-case`: business logic inside a module (the step between a migration and an endpoint)
  - `db-migration`: adding or changing tables
  - `auth-otp`: phone/OTP sign-in, tokens, roles, verification tiers
  - `notification-event`: SMS/push off the back of a business event
  - `observability`: structured logs, request ids, audit entries
  - `write-adr`: a significant decision that needs recording in `docs/adr/`
  - `module-boundary-check`: run before finishing any backend task

  **Clients**
  - `android-screen`: a Compose screen (state → Room → UI, M3, budget)
  - `ios-screen`: a SwiftUI screen (HIG patterns, not ported Material)
  - `web-page`: a Next.js poster-dashboard or admin page
  - `ussd-screen`: adding/changing a USSD menu
  - `offline-operation`: a new action that must work offline (client outbox + server)

  **Quality gates**
  - `write-tests`: what to test and at which level
  - `accessibility-check`: before finishing any UI work
  - `performance-budget`: before adding a dependency, field, image or release build
  - `privacy-review`: anything touching phone numbers, IDs or location (Act 843)
  - `demo-check`: run the demo script from architecture.md §16

## External skills (user-level, not in this repo)
These aren't committed here — they live in `~/.claude/skills/` and are generic, so they're referenced rather than vendored. A teammate who clones the repo won't have them; install them separately if needed.

| Task | Skill |
|---|---|
| Writing Swift (concurrency, SwiftData, Swift Testing) | `write-swift` |
| iOS feel — gestures, springs, interruptible motion | `apple-design` |
| UI polish and component detail | `emil-design-eng` |
| Visual direction for the web app | `frontend-design` |
| Web motion, if any | `animate` |
| Charts in the admin panel | `dataviz` |
| Reviewing a diff | `code-review`, `security-review` |

WERK's own rules win wherever they conflict: an external skill suggesting a heavier library, an embedded map, animation that costs startup time, or images in a list is overruled by `performance-budget` and `AGENTS.md`.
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
