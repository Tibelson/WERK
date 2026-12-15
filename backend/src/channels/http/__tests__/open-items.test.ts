import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import { resetConfig } from '../../../platform/config.ts';

/**
 * The pre-deployment items from docs/milestones/README.md, each proven by
 * trying to break it: scoped idempotency keys, security headers, rate limits,
 * account deletion, and hiding jobs that have already started.
 */
describe('pre-deployment hardening', () => {
  let app: Express;
  let providers: ReturnType<typeof createFakeProviders>;
  let n = 0;
  const saved = { ...process.env };

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    resetConfig();
    providers = createFakeProviders();
    app = createApp(providers);
  });
  afterEach(() => {
    process.env = { ...saved };
    resetConfig();
  });
  afterAll(closePool);

  const phone = () => `+23326${String(1_000_000 + (n += 1) + Math.floor(Math.random() * 900) * 1000).slice(-7)}`;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function signIn(role: 'worker' | 'poster', p = phone()) {
    const otp = await request(app).post('/v1/auth/otp/request').send({ phone: p });
    const v = await request(app).post('/v1/auth/otp/verify').send({ phone: p, code: otp.body.dev_code, role });
    expect(v.status).toBe(200);
    return { id: v.body.user.id as string, token: v.body.access_token as string, refresh: v.body.refresh_token as string, phone: p };
  }

  // ───────────────────────── idempotency keys are scoped ─────────────────────────
  it("refuses another user's idempotency key instead of returning their result", async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    const stranger = await signIn('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const opId = crypto.randomUUID();

    const mine = await request(app)
      .post('/v1/sync')
      .set(auth(worker.token))
      .send({ ops: [{ id: opId, type: 'APPLY', payload: { job_id: job.id } }] });
    expect(mine.body.results[0].status).toBe('ok');

    // The application id (= the key) is visible to the poster; replaying it as
    // someone else must not hand back the worker's stored application.
    const replay = await request(app)
      .post('/v1/sync')
      .set(auth(stranger.token))
      .send({ ops: [{ id: opId, type: 'APPLY', payload: { job_id: job.id } }] });
    expect(replay.body.results[0]).toEqual({ id: opId, status: 'rejected', reason: 'IDEMPOTENCY_KEY_REUSED' });

    // Same user, same key, different operation: also refused.
    const otherOp = await request(app)
      .post('/v1/sync')
      .set(auth(worker.token))
      .send({ ops: [{ id: opId, type: 'REPORT', payload: { agreement_id: crypto.randomUUID(), type: 'other' } }] });
    expect(otherOp.body.results[0].reason).toBe('IDEMPOTENCY_KEY_REUSED');

    // And over HTTP: the poster reusing the application id as an accept key.
    const accept = await request(app)
      .post(`/v1/applications/${opId}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', opId);
    expect(accept.status).toBe(409);
    expect(accept.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  // ───────────────────────────── security headers ─────────────────────────────
  it('sends security headers and keeps authenticated answers out of caches', async () => {
    const worker = await signIn('worker');
    const res = await request(app).get('/v1/me').set(auth(worker.token));
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  // ─────────────────────────────── rate limits ───────────────────────────────
  it('limits requests per client and says when to retry', async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '3';
    resetConfig();
    app = createApp(providers);
    for (let i = 0; i < 3; i += 1) expect((await request(app).get('/v1/jobs')).status).toBe(401);
    const over = await request(app).get('/v1/jobs');
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('RATE_LIMITED');
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
    // The USSD callback is exempt: the aggregator is one IP for every caller.
    const ussd = await request(app).post('/v1/ussd/callback').query({ key: 'dev-ussd-key' }).type('form')
      .send({ sessionId: 's', phoneNumber: '+233241234567', text: '' });
    expect(ussd.status).toBe(200);
  });

  it('limits sign-in code requests per IP across different numbers', async () => {
    process.env.OTP_REQUESTS_PER_IP_PER_HOUR = '2';
    resetConfig();
    app = createApp(providers);
    expect((await request(app).post('/v1/auth/otp/request').send({ phone: phone() })).status).toBe(202);
    expect((await request(app).post('/v1/auth/otp/request').send({ phone: phone() })).status).toBe(202);
    const third = await request(app).post('/v1/auth/otp/request').send({ phone: phone() });
    expect(third.status).toBe(429);
    expect(providers.sms.sent).toHaveLength(2);
  });

  it('stops sending sign-in codes after the daily total, whatever the IP', async () => {
    process.env.OTP_DAILY_LIMIT = '2';
    resetConfig();
    app = createApp(providers);
    await request(app).post('/v1/auth/otp/request').send({ phone: phone() });
    await request(app).post('/v1/auth/otp/request').send({ phone: phone() });
    const res = await request(app).post('/v1/auth/otp/request').send({ phone: phone() });
    expect(res.status).toBe(429);
    expect(providers.sms.sent).toHaveLength(2);
  });

  // ───────────────────────────── account deletion ─────────────────────────────
  it('deletes an account: erases personal data, keeps shared records, kills its tokens', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    await request(app).patch('/v1/me').set(auth(worker.token)).send({ name: 'Ama', area: 'Adum', bio: 'Waiter' });
    await request(app).put('/v1/me/devices').set(auth(worker.token)).send({ platform: 'android', token: 'tok-1' });
    const upload = await request(app)
      .post('/v1/verifications')
      .set(auth(worker.token))
      .field('id_type', 'ghana_card').field('id_number', 'GHA-1').field('consent', 'true')
      .attach('image', Buffer.from([0xff, 0xd8, 0xff, 1]), { filename: 'id.jpg', contentType: 'image/jpeg' });
    expect(upload.status).toBe(202);
    expect(providers.files.objects.size).toBe(1);

    // A finished job (kept for the poster), and an open application (withdrawn).
    const done = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const open = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const applied = await request(app).post(`/v1/jobs/${done.id}/applications`).set(auth(worker.token)).set('Idempotency-Key', crypto.randomUUID()).send({});
    const ag = await request(app).post(`/v1/applications/${applied.body.id}/accept`).set(auth(poster.token)).set('Idempotency-Key', crypto.randomUUID());
    for (const who of [worker, poster]) {
      await request(app).post(`/v1/agreements/${ag.body.id}/complete`).set(auth(who.token)).set('Idempotency-Key', crypto.randomUUID());
    }
    await request(app).post(`/v1/jobs/${open.id}/applications`).set(auth(worker.token)).set('Idempotency-Key', crypto.randomUUID()).send({});

    const del = await request(app).delete('/v1/me').set(auth(worker.token));
    expect(del.status).toBe(204);

    // Personal data gone.
    const u = (await getPool().query('SELECT phone, name, area, deleted_at FROM users WHERE id = $1', [worker.id])).rows[0];
    expect(u).toMatchObject({ phone: null, name: null, area: null });
    expect(u.deleted_at).toBeTruthy();
    expect((await getPool().query('SELECT count(*)::int AS n FROM verifications WHERE user_id = $1', [worker.id])).rows[0].n).toBe(0);
    expect(providers.files.objects.size).toBe(0);
    expect((await getPool().query('SELECT count(*)::int AS n FROM device_tokens')).rows[0].n).toBe(0);
    expect((await getPool().query('SELECT bio FROM worker_profiles WHERE user_id = $1', [worker.id])).rows[0].bio).toBeNull();

    // Open work released; shared records kept, shown as "Deleted user".
    const apps = await request(app).get(`/v1/jobs/${open.id}/applications`).set(auth(poster.token));
    // The poster still sees the application, withdrawn, from a "Deleted user" — never a name or number.
    expect(apps.body.items).toHaveLength(1);
    expect(apps.body.items[0]).toMatchObject({ status: 'withdrawn', name: 'Deleted user' });
    const all = await getPool().query('SELECT status FROM applications WHERE job_id = $1', [open.id]);
    expect(all.rows[0].status).toBe('withdrawn');
    const kept = await request(app).get(`/v1/agreements/${ag.body.id}`).set(auth(poster.token));
    expect(kept.status).toBe(200);
    expect(kept.body.contact_phone ?? null).toBeNull();

    // Every token dies at once; the number can sign up again as a new account.
    expect((await request(app).get('/v1/me').set(auth(worker.token))).status).toBe(401);
    expect((await request(app).post('/v1/auth/token/refresh').send({ refresh_token: worker.refresh })).status).not.toBe(200);
    const again = await signIn('worker', worker.phone);
    expect(again.id).not.toBe(worker.id);

    // Audited.
    expect((await getPool().query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'account.deleted'`)).rows[0].n).toBe(1);
  });

  it('refuses deletion while accepted work is unfinished', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const applied = await request(app).post(`/v1/jobs/${job.id}/applications`).set(auth(worker.token)).set('Idempotency-Key', crypto.randomUUID()).send({});
    await request(app).post(`/v1/applications/${applied.body.id}/accept`).set(auth(poster.token)).set('Idempotency-Key', crypto.randomUUID());

    for (const who of [worker, poster]) {
      const res = await request(app).delete('/v1/me').set(auth(who.token));
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ACCOUNT_HAS_ACTIVE_WORK');
    }
    // Nothing changed.
    expect((await request(app).get('/v1/me').set(auth(worker.token))).status).toBe(200);
  });

  // ───────────────────────── jobs that already started ─────────────────────────
  it('hides jobs that have already started from workers, not from their poster', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    const future = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const past = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    await getPool().query(`UPDATE jobs SET starts_at = now() - interval '2 days' WHERE id = $1`, [past.id]);

    const browse = await request(app).get('/v1/jobs').set(auth(worker.token));
    expect(browse.body.items.map((j: { id: string }) => j.id)).toEqual([future.id]);

    const first = await request(app).get('/v1/sync/changes').set(auth(worker.token));
    expect(first.body.jobs.map((j: { id: string }) => j.id)).toEqual([future.id]);

    const own = await request(app).get('/v1/jobs').set(auth(poster.token));
    expect(own.body.items).toHaveLength(2);
  });
});
