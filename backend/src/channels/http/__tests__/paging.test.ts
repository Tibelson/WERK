import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool } from '../../../platform/db/pool.ts';
import { truncateAll, makeUser, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import * as identity from '../../../modules/identity/index.ts';

/**
 * Lists page 20 at a time with an opaque keyset cursor: every row exactly
 * once across pages, the last page has `next_cursor: null`, and a tampered
 * cursor is a 400, never a silent first page.
 */
describe('list pagination', () => {
  let app: Express;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    app = createApp(createFakeProviders());
  });
  afterAll(closePool);

  async function as(role: 'worker' | 'poster') {
    const u = await withTransaction((tx) => makeUser(tx, { role }));
    const { access_token } = await identity.issueTokens(u.id, role);
    return { id: u.id, auth: { Authorization: `Bearer ${access_token as string}` } };
  }

  async function drain(path: string, auth: Record<string, string>) {
    const ids: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: request.Response = await request(app)
        .get(path)
        .query(cursor ? { cursor } : {})
        .set(auth);
      expect(res.status).toBe(200);
      expect(res.body.items.length).toBeLessThanOrEqual(20);
      ids.push(...res.body.items.map((i: { id?: string; application_id?: string }) => i.id ?? i.application_id!));
      cursor = res.body.next_cursor ?? null;
      pages += 1;
    } while (cursor && pages < 10);
    return { ids, pages };
  }

  it('pages job browsing and a poster’s own jobs, each row exactly once', async () => {
    const poster = await as('poster');
    const worker = await as('worker');
    for (let i = 0; i < 25; i += 1) await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));

    const browse = await drain('/v1/jobs', worker.auth);
    expect(browse.pages).toBe(2);
    expect(new Set(browse.ids).size).toBe(25);

    const own = await drain('/v1/jobs', poster.auth);
    expect(new Set(own.ids).size).toBe(25);
  });

  it('pages applicants and my applications', async () => {
    const poster = await as('poster');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id, slots: 50 }));
    const workers = [];
    for (let i = 0; i < 22; i += 1) {
      const w = await as('worker');
      workers.push(w);
      await request(app)
        .post(`/v1/jobs/${job.id}/applications`)
        .set(w.auth)
        .set('Idempotency-Key', crypto.randomUUID())
        .send({});
    }
    const applicants = await drain(`/v1/jobs/${job.id}/applications`, poster.auth);
    expect(new Set(applicants.ids).size).toBe(22);

    const mine = await request(app).get('/v1/me/applications').set(workers[0]!.auth);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.next_cursor).toBeNull();
  });

  it('rejects a tampered cursor with VALIDATION_FAILED', async () => {
    const worker = await as('worker');
    const res = await request(app).get('/v1/jobs').query({ cursor: 'not-a-cursor' }).set(worker.auth);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
