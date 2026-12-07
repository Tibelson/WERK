import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, makeUser, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import * as identity from '../../../modules/identity/index.ts';

/**
 * The sync channel over HTTP, against real PostgreSQL.
 *
 * Covers the rules in rules/sync-offline.md: per-op idempotency, independent
 * processing, server-wins conflicts, and an opaque cursor that never repeats
 * or drops a change.
 */
describe('sync channel', () => {
  let app: Express;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    app = createApp(createFakeProviders());
  });
  afterAll(closePool);

  async function tokenFor(role: 'worker' | 'poster') {
    const user = await withTransaction((tx) => makeUser(tx, { role }));
    const { access_token } = await identity.issueTokens(user.id, role);
    return { id: user.id, token: access_token as string };
  }
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function push(token: string, ops: unknown[]) {
    return request(app).post('/v1/sync').set(auth(token)).send({ ops });
  }

  it('applies offline, and a replayed op returns the stored result with exactly one row', async () => {
    const poster = await tokenFor('poster');
    const worker = await tokenFor('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const op = { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: job.id } };

    const first = await push(worker.token, [op]);
    const again = await push(worker.token, [op]);

    expect(first.status).toBe(200);
    expect(first.body.results[0]).toMatchObject({ id: op.id, status: 'ok', entity_type: 'application' });
    // The op id is the application id, so the offline row keeps its identity.
    expect(first.body.results[0].entity.id).toBe(op.id);
    expect(again.body).toEqual(first.body);

    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM applications WHERE job_id = $1', [
      job.id,
    ]);
    expect(rows[0].n).toBe(1);
  });

  it('processes each op independently: a filled job is rejected, the next op still runs', async () => {
    const poster = await tokenFor('poster');
    const early = await tokenFor('worker');
    const late = await tokenFor('worker');
    const full = await withTransaction((tx) => makeJob(tx, { posterId: poster.id, slots: 1 }));
    const other = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));

    // Someone else got the only slot while `late` was offline.
    const applied = await push(early.token, [
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: full.id } },
    ]);
    const accept = await request(app)
      .post(`/v1/applications/${applied.body.results[0].entity.id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());
    expect(accept.status).toBe(201);

    const res = await push(late.token, [
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: full.id } },
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: other.id } },
      { id: crypto.randomUUID(), type: 'APPLY', payload: { nonsense: true } },
    ]);

    expect(res.status).toBe(200);
    expect(res.body.results.map((r: { status: string; reason?: string }) => [r.status, r.reason])).toEqual([
      ['rejected', 'JOB_FILLED'],
      ['ok', undefined],
      ['rejected', 'VALIDATION_FAILED'],
    ]);
  });

  it('accepts a report offline even while completion is on hold, and merges completions', async () => {
    const poster = await tokenFor('poster');
    const worker = await tokenFor('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const applied = await push(worker.token, [
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: job.id } },
    ]);
    const agreement = await request(app)
      .post(`/v1/applications/${applied.body.results[0].entity.id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());
    const agreementId = agreement.body.id as string;

    const res = await push(worker.token, [
      { id: crypto.randomUUID(), type: 'COMPLETE', payload: { agreement_id: agreementId } },
      { id: crypto.randomUUID(), type: 'REPORT', payload: { agreement_id: agreementId, type: 'not_paid' } },
      { id: crypto.randomUUID(), type: 'COMPLETE', payload: { agreement_id: agreementId } },
    ]);

    expect(res.body.results[0]).toMatchObject({ status: 'ok', entity_type: 'completion' });
    expect(res.body.results[0].entity.worker_confirmed_at).toBeTruthy();
    expect(res.body.results[1]).toMatchObject({ status: 'ok', entity_type: 'report' });
    // An open report puts completion on hold.
    expect(res.body.results[2]).toMatchObject({ status: 'rejected', reason: 'REPORT_OPEN' });
  });

  it('refuses ops on someone else’s agreement', async () => {
    const poster = await tokenFor('poster');
    const worker = await tokenFor('worker');
    const stranger = await tokenFor('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const applied = await push(worker.token, [
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: job.id } },
    ]);
    const agreement = await request(app)
      .post(`/v1/applications/${applied.body.results[0].entity.id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());

    const res = await push(stranger.token, [
      { id: crypto.randomUUID(), type: 'COMPLETE', payload: { agreement_id: agreement.body.id } },
    ]);
    expect(res.body.results[0]).toMatchObject({ status: 'rejected', reason: 'NOT_ALLOWED' });
  });

  it('pulls changes with a cursor that neither repeats nor drops rows', async () => {
    const poster = await tokenFor('poster');
    const worker = await tokenFor('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));

    const first = await request(app).get('/v1/sync/changes').set(auth(worker.token));
    expect(first.status).toBe(200);
    expect(first.body.jobs.map((j: { id: string }) => j.id)).toEqual([job.id]);
    expect(first.body.has_more).toBe(false);

    // Nothing changed: an empty page, and the cursor still works.
    const quiet = await request(app)
      .get('/v1/sync/changes')
      .query({ since: first.body.next_cursor })
      .set(auth(worker.token));
    expect(quiet.body).toMatchObject({ jobs: [] });
    expect(quiet.body.applications).toEqual([]);

    // Apply and get accepted: the application and the agreement arrive.
    const applied = await push(worker.token, [
      { id: crypto.randomUUID(), type: 'APPLY', payload: { job_id: job.id } },
    ]);
    const agreement = await request(app)
      .post(`/v1/applications/${applied.body.results[0].entity.id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());

    const after = await request(app)
      .get('/v1/sync/changes')
      .query({ since: quiet.body.next_cursor })
      .set(auth(worker.token));
    expect(after.body.applications).toHaveLength(1);
    expect(after.body.applications[0].status).toBe('accepted');
    expect(after.body.agreements.map((a: { id: string }) => a.id)).toEqual([agreement.body.id]);
    // The job filled: it reaches the device so it leaves the local open list.
    expect(after.body.jobs[0]).toMatchObject({ id: job.id, status: 'filled' });

    // The poster confirms done: the worker learns through the agreement row.
    await request(app)
      .post(`/v1/agreements/${agreement.body.id}/complete`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());
    const confirmed = await request(app)
      .get('/v1/sync/changes')
      .query({ since: after.body.next_cursor })
      .set(auth(worker.token));
    expect(confirmed.body.agreements).toHaveLength(1);
    expect(confirmed.body.agreements[0].completion.poster_confirmed_at).toBeTruthy();
  });

  it('pages with has_more until the feed is drained', async () => {
    const poster = await tokenFor('poster');
    const worker = await tokenFor('worker');
    for (let i = 0; i < 5; i += 1) await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));

    const seen: string[] = [];
    let since: string | undefined;
    for (let page = 0; page < 10; page += 1) {
      const res = await request(app)
        .get('/v1/sync/changes')
        .query({ limit: 2, ...(since ? { since } : {}) })
        .set(auth(worker.token));
      seen.push(...res.body.jobs.map((j: { id: string }) => j.id));
      since = res.body.next_cursor;
      if (!res.body.has_more) break;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('rejects a tampered cursor with VALIDATION_FAILED', async () => {
    const worker = await tokenFor('worker');
    const res = await request(app)
      .get('/v1/sync/changes')
      .query({ since: 'not-a-cursor' })
      .set(auth(worker.token));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
