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

### [ios] `POST /v1/verifications` must accept multipart/form-data
- File(s): `backend/src/channels/http/routes.ts` (verifications route), a multipart parser
- Change: parse the `multipart/form-data` body the contract describes (`id_type`, `id_number`, `image`, `consent`); today the route reads `req.body` JSON and `image_key`, so a multipart request arrives with no fields and fails validation
- Why: the iOS ID verification screen sends multipart with a compressed JPEG, as the contract says
- Stub used meanwhile: tested against the prism mock (`WERK_API_BASE_URL=http://127.0.0.1:4010`)
- Done on `claude/pensive-chandrasekhar-9b750c` (d0fc992): the iOS upload got 202, a `verifications` row with a hashed number and an image, tier `id_submitted`; neither the raw ID number nor the phone appeared in the server log. Closes when it reaches main

### [ios] `GET /v1/me` should return `categories` and `bio`
- File(s): `backend/src/channels/http/serializers.ts` (`me`)
- Change: include `categories` and `bio` (both in the `Me` schema) once `PATCH /v1/me` lands
- Why: the Profile screen shows and edits them; without them the edit form starts empty
- Stub used meanwhile: the app keeps its last known values when the fields are absent
- Done on `claude/pensive-chandrasekhar-9b750c` (11b7b3c): seen in the iOS app against that branch's backend; closes when it reaches main

### [ios] Sync-pulled jobs should carry `poster.id`
- File(s): `backend/src/channels/sync/changes.ts` (`s.jobFull(job, …)` gets no `poster`)
- Change: pass the poster (at least `poster.id`) so a poster's phone can tell its own jobs from the open ones
- Why: "My Jobs" on iOS needs it offline
- Stub used meanwhile: the app marks jobs returned by `GET /v1/jobs` (a poster's own list) and jobs it posted itself
- Done on `claude/pensive-chandrasekhar-9b750c` (d0fc992); the app already reads `poster.id` from pulled jobs. Closes when it reaches main

### [ios] `can_rate` should be false once this user has rated
- File(s): `backend/src/channels/sync/changes.ts`, `routes.ts` (`canRate: …`)
- Change: `can_rate` = both confirmed **and** no rating by this user yet (the contract's description)
- Why: today it stays true after rating, so a second phone would offer Rate again and get `ALREADY_RATED`
- Stub used meanwhile: iOS keeps `myRatingStars` locally and treats `ALREADY_RATED` as rated
- Done on `claude/pensive-chandrasekhar-9b750c` (d0fc992). Closes when it reaches main

## Done

### [ios] Sync channel on the backend that clients run against
- File(s): branch `claude/pensive-chandrasekhar-9b750c` (commit e71ff7a, `backend/src/channels/sync/`)
- Change: merge the sync channel into main, so `npm run be:dev` on :3001 serves `POST /v1/sync` and `GET /v1/sync/changes`
- Why: the iOS app syncs only through these two endpoints; the backend on main returns 404 for them
- Stub used meanwhile: ran that branch's backend on :3002 and launched the app with `WERK_API_BASE_URL=http://127.0.0.1:3002`
- Done: e71ff7a fast-forwarded into main on 2026-12-07; backend tests 37/37 on main
