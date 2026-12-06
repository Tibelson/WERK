# Lane guard

A **lane** keeps a Claude session focused on one part of the codebase. When you start Claude with `WERK_LANE` set, the hook `scripts/hooks/guard-lane.sh` blocks any edit outside that lane's folders. This stops a "fix the Android list screen" task from quietly changing the backend or the API contract.

```bash
WERK_LANE=android claude     # can only edit android/
claude                       # no lane = full access (contract, migrations, cross-cutting work)
```

| `WERK_LANE` | May edit |
|---|---|
| `identity` | `backend/src/modules/identity/`, `backend/src/shared/auth/` |
| `jobs` | `backend/src/modules/jobs/`, `tasks/`, `payments/` |
| `channels` | `backend/src/channels/`, `backend/src/modules/notifications/`, `backend/src/shared/idempotency/` |
| `web` | `web/` |
| `android` | `android/` |
| `ios` | `ios/` |
| unset or `all` | everything |

Every lane may also write `docs/requests.md`.

## When a lane needs a change outside its folders
Claude writes it to `docs/requests.md` (for example "add `reason` to the sync response in openapi.yaml") and continues with a stub. Later, start a session **without** a lane to make the shared change (`openapi.yaml`, migrations, another module's exports), then tick it off.

## Notes
- The hook needs `jq`.
- The guard checks file edits only. It doesn't stop shell commands, so rely on the rules and the `reviewer` agent for those.
- Add or change lanes by editing the `case` block in `scripts/hooks/guard-lane.sh` and this table.
