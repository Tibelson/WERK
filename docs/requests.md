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

### [web] Backend route for the signed ID-image URL
- File(s): `backend/src/channels/http/routes.ts`, `backend/src/modules/identity/index.ts`
- Change: implement `GET /v1/admin/verifications/{verification_id}/image` as the contract already declares it — admin only, returns `{ url, expires_at }` (a short-lived signed URL for the stored `image_key`), and writes an audit entry (`verification.image_viewed`) on every call
- Why: the admin ID queue's "View ID photo" button calls it; on main the route does not exist (404), so admins cannot see the photo they are approving. Related: `POST /v1/verifications` stores `image_key` from the JSON body rather than accepting the multipart upload the contract describes, so real submissions have `has_image: false`
- Stub used meanwhile: the web button is built and tested against the prism mock (`e2e/admin-flow.spec.ts`); against the real backend it shows "No photo" for image-less submissions and an inline error otherwise
- Done: built on the Stage 3 branch at d0fc992 (`{ url, expires_at }`, 5-minute signed `/v1/files/{token}` link served `no-store`, audited); multipart upload too. Verified from the web by `e2e/web-live.spec.ts` ("admin opens a submitted ID photo").


### [ios] Sync channel on the backend that clients run against
- File(s): branch `claude/pensive-chandrasekhar-9b750c` (commit e71ff7a, `backend/src/channels/sync/`)
- Change: merge the sync channel into main, so `npm run be:dev` on :3001 serves `POST /v1/sync` and `GET /v1/sync/changes`
- Why: the iOS app syncs only through these two endpoints; the backend on main returns 404 for them
- Stub used meanwhile: ran that branch's backend on :3002 and launched the app with `WERK_API_BASE_URL=http://127.0.0.1:3002`
- Done: e71ff7a fast-forwarded into main on 2026-12-07; backend tests 37/37 on main
