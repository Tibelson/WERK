import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool } from '../../../platform/db/pool.ts';
import { truncateAll, makeUser, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import * as identity from '../../../modules/identity/index.ts';
import * as jobs from '../../../modules/jobs/index.ts';
import * as tasks from '../../../modules/tasks/index.ts';

describe('my agreements state filter', () => {
  const app = createApp(createFakeProviders());
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);

  async function user(role: 'worker' | 'poster') {
    const u = await withTransaction((tx) => makeUser(tx, { role }));
    const tokens = await identity.issueTokens(u.id, role);
    return { id: u.id, auth: { Authorization: `Bearer ${tokens.access_token}` } };
  }

  async function agreement(workerId: string, posterId: string, confirmations = 0, order = 0) {
    return withTransaction(async (tx) => {
      const job = await makeJob(tx, { posterId });
      const application = await jobs.applyToJob(tx, {
        applicationId: crypto.randomUUID(),
        jobId: job.id,
        workerId,
        workerTier: 'phone',
      });
      const a = await jobs.acceptApplicant(tx, { applicationId: application.id, posterId });
      // Fixed ordering, including equal timestamps in the state-matrix test.
      // Past starts also prove that "upcoming" depends on confirmations, not time.
      await tx.query('UPDATE agreements SET starts_at = $2 WHERE id = $1', [
        a.id,
        new Date(Date.UTC(2020, 0, 1) - order * 1000),
      ]);
      if (confirmations > 0)
        await tasks.confirmDone(tx, { agreementId: a.id, actorId: workerId, workerId, posterId });
      if (confirmations > 1)
        await tasks.confirmDone(tx, { agreementId: a.id, actorId: posterId, workerId, posterId });
      return a;
    });
  }

  async function drain(auth: Record<string, string>, state?: string) {
    const ids: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await request(app)
        .get('/v1/me/agreements')
        .query({ ...(state ? { state } : {}), ...(cursor ? { cursor } : {}) })
        .set(auth);
      expect(res.status).toBe(200);
      sizes.push(res.body.items.length);
      ids.push(...res.body.items.map((a: { id: string }) => a.id));
      cursor = res.body.next_cursor;
      expect(sizes.length).toBeLessThan(20);
    } while (cursor);
    expect(new Set(ids).size).toBe(ids.length);
    return { ids, sizes };
  }

  it.each(['worker', 'poster'] as const)(
    'classifies confirmations for a %s and excludes other users',
    async (role) => {
      const worker = await user('worker');
      const poster = await user('poster');
      const auth = role === 'worker' ? worker.auth : poster.auth;
      const pending = await agreement(worker.id, poster.id);
      const empty = await agreement(worker.id, poster.id);
      await withTransaction((tx) => tasks.ensureCompletion(tx, empty.id));
      const oneSide = await agreement(worker.id, poster.id, 1);
      const posterOnly = await agreement(worker.id, poster.id);
      await withTransaction((tx) =>
        tasks.confirmDone(tx, {
          agreementId: posterOnly.id,
          actorId: poster.id,
          workerId: worker.id,
          posterId: poster.id,
        }),
      );
      const complete = await agreement(worker.id, poster.id, 2);
      // A dispute after completion and no payment do not undo the confirmations.
      await withTransaction((tx) =>
        tasks.openReport(tx, {
          reportId: crypto.randomUUID(),
          agreementId: complete.id,
          reporterId: worker.id,
          workerId: worker.id,
          posterId: poster.id,
          type: 'not_paid',
        }),
      );
      const stranger = await user(role);
      await agreement(
        role === 'worker' ? stranger.id : worker.id,
        role === 'poster' ? stranger.id : poster.id,
        2,
      );

      expect((await drain(auth, 'upcoming')).ids.sort()).toEqual(
        [pending.id, empty.id, oneSide.id, posterOnly.id].sort(),
      );
      expect((await drain(auth, 'completed')).ids).toEqual([complete.id]);
      const all = await drain(auth, 'all');
      expect(all.ids).toHaveLength(5);
      expect((await drain(auth)).ids).toEqual(all.ids);
    },
  );

  it('fills filtered pages across a whole nonmatching batch without skipping matches', async () => {
    const worker = await user('worker');
    const poster = await user('poster');
    const upcoming: string[] = [];
    const completed: string[] = [];
    for (let i = 0; i < 126; i += 1) {
      const done = i >= 101;
      const a = await agreement(worker.id, poster.id, done ? 2 : 0, done ? 101 : i);
      (done ? completed : upcoming).push(a.id);
    }
    const done = await drain(worker.auth, 'completed');
    expect(done.ids).toEqual(completed.sort().reverse());
    expect(done.sizes).toEqual([20, 5]);
    const pending = await drain(poster.auth, 'upcoming');
    expect(pending.ids).toEqual(upcoming);
    expect(pending.sizes).toEqual([20, 20, 20, 20, 20, 1]);
  });

  it('returns empty lists and rejects invalid states, cursors, and unauthenticated requests', async () => {
    const worker = await user('worker');
    for (const state of ['all', 'upcoming', 'completed']) {
      expect(await drain(worker.auth, state)).toEqual({ ids: [], sizes: [0] });
    }
    for (const query of [
      'state=invalid',
      'state=',
      'state=upcoming&state=completed',
      'state=completed&cursor=broken',
    ]) {
      const res = await request(app).get(`/v1/me/agreements?${query}`).set(worker.auth);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect((await request(app).get('/v1/me/agreements?state=completed')).status).toBe(401);
  });
});
