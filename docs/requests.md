# Changes needed outside a lane

When a session running with `WERK_LANE` needs a change it isn't allowed to make (`openapi.yaml`, migrations, another module's exports), it records it here. A session without a lane makes the change and moves it to **Done**. See `docs/lanes.md`.

Format:
```
### [lane] short title
- File(s): openapi.yaml / migrations / modules/<x>/index.ts
- Change: exact field/endpoint/function needed
- Why: what it blocks
- Stub used meanwhile:
```

## Open

## Done

### [android] Gate the agent role behind an invite code
- File(s): openapi.yaml (`/v1/auth/otp/verify` body), modules/identity
- Change: an `invite_code` on first sign-up when `role` is `agent` (docs/android.md §6: "unlocked by an agent invite code verified online once"), rejected with `NOT_ALLOWED` if missing or wrong
- Why: today anyone can sign up as an agent and register workers in other people's names; the SMS confirmation step limits the harm but does not stop it
- Stub used meanwhile: the Android sign-in offers "Register workers (agent)" with no code; the server's role check is the only gate
- Done: backend + contract at f7bc574 on `claude/pensive-chandrasekhar-9b750c` (`invite_code` on `/v1/auth/otp/verify`, 403 `NOT_ALLOWED`, OTP not consumed, case-insensitive, demo code `WERK-AGENT-DEMO`); Android sends it when "Register workers (agent)" is picked, keeps the code step on `NOT_ALLOWED` so the same OTP can be retried, and keeps the agent role in the session afterwards. Checked on `werk_pixel` against f7bc574 on 2026-12-07.


### [ios] Sync channel on the backend that clients run against
- File(s): branch `claude/pensive-chandrasekhar-9b750c` (commit e71ff7a, `backend/src/channels/sync/`)
- Change: merge the sync channel into main, so `npm run be:dev` on :3001 serves `POST /v1/sync` and `GET /v1/sync/changes`
- Why: the iOS app syncs only through these two endpoints; the backend on main returns 404 for them
- Stub used meanwhile: ran that branch's backend on :3002 and launched the app with `WERK_API_BASE_URL=http://127.0.0.1:3002`
- Done: e71ff7a fast-forwarded into main on 2026-12-07; backend tests 37/37 on main
