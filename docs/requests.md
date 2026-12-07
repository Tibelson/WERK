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

### [ios] Sync channel on the backend that clients run against
- File(s): branch `claude/pensive-chandrasekhar-9b750c` (commit e71ff7a, `backend/src/channels/sync/`)
- Change: merge the sync channel into main, so `npm run be:dev` on :3001 serves `POST /v1/sync` and `GET /v1/sync/changes`
- Why: the iOS app syncs only through these two endpoints; the backend on main returns 404 for them
- Stub used meanwhile: ran that branch's backend on :3002 and launched the app with `WERK_API_BASE_URL=http://127.0.0.1:3002`
- Done: e71ff7a fast-forwarded into main on 2026-12-07; backend tests 37/37 on main
