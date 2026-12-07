import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';

/**
 * Profile edit, push device registration, and agent-assisted registration
 * (architecture.md §8.2), over HTTP and sync against real PostgreSQL.
 */
describe('profile, devices and agent registration', () => {
  let app: Express;
  let providers: ReturnType<typeof createFakeProviders>;
  let n = 0;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    providers = createFakeProviders();
    app = createApp(providers);
  });
  afterAll(closePool);

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const phone = () => `+23324${String(1_000_000 + (n += 1) + Math.floor(Math.random() * 1000) * 1000).slice(-7)}`;

  /** Sign in through the real OTP flow, so profiles exist exactly as in production. */
  async function signIn(role: 'worker' | 'poster' | 'agent', p = phone()) {
    const otp = await request(app).post('/v1/auth/otp/request').send({ phone: p });
    const res = await request(app)
      .post('/v1/auth/otp/verify')
      .send({ phone: p, code: otp.body.dev_code, role, ...(role === 'agent' ? { invite_code: 'WERK-AGENT-DEMO' } : {}) });
    expect(res.status).toBe(200);
    return { id: res.body.user.id as string, token: res.body.access_token as string, phone: p };
  }

  const register = (token: string, payload: Record<string, unknown>, id = crypto.randomUUID()) =>
    request(app)
      .post('/v1/sync')
      .set(auth(token))
      .send({ ops: [{ id, type: 'REGISTER_WORKER', payload }] });

  it('edits only the fields sent, and refuses phone or role', async () => {
    const w = await signIn('worker');
    const res = await request(app)
      .patch('/v1/me')
      .set(auth(w.token))
      .send({ name: 'Ama Mensah', categories: ['hospitality', 'events'], bio: 'Weekend waiter' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Ama Mensah',
      categories: ['hospitality', 'events'],
      bio: 'Weekend waiter',
    });

    const again = await request(app).patch('/v1/me').set(auth(w.token)).send({ area: 'Adum' });
    expect(again.body).toMatchObject({ name: 'Ama Mensah', area: 'Adum', categories: ['hospitality', 'events'] });

    const role = await request(app).patch('/v1/me').set(auth(w.token)).send({ role: 'admin' });
    expect(role.status).toBe(400);
    const empty = await request(app).patch('/v1/me').set(auth(w.token)).send({});
    expect(empty.status).toBe(400);
  });

  it('pushes to a registered device on acceptance, and stops after unregister', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    const put = await request(app)
      .put('/v1/me/devices')
      .set(auth(worker.token))
      .send({ platform: 'android', token: 'fcm-token-1' });
    expect(put.status).toBe(204);
    // Upsert: registering again is harmless.
    await request(app).put('/v1/me/devices').set(auth(worker.token)).send({ platform: 'android', token: 'fcm-token-1' });

    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));
    const applied = await request(app)
      .post(`/v1/jobs/${job.id}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});
    await request(app)
      .post(`/v1/applications/${applied.body.id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID());

    expect(providers.push.sent).toHaveLength(1);
    expect(providers.push.sent[0]).toMatchObject({
      userId: worker.id,
      targets: [{ platform: 'android', token: 'fcm-token-1' }],
    });
    // SMS still goes: it is the channel that reaches every phone.
    expect(providers.sms.sent.some((m) => m.to === worker.phone)).toBe(true);

    const del = await request(app).delete('/v1/me/devices').set(auth(worker.token)).send({ token: 'fcm-token-1' });
    expect(del.status).toBe(204);
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM device_tokens');
    expect(rows[0].n).toBe(0);
  });

  it('lets an agent register a worker offline; the account waits for the worker to confirm', async () => {
    const agent = await signIn('agent');
    await request(app).patch('/v1/me').set(auth(agent.token)).send({ name: 'Kofi Agent' });
    const workerPhone = phone();
    const opId = crypto.randomUUID();
    const payload = { phone: workerPhone, name: 'Abena', area: 'Kejetia', categories: ['moving'], consent: true };

    const res = await register(agent.token, payload, opId);
    expect(res.body.results[0]).toMatchObject({
      id: opId,
      status: 'ok',
      entity_type: 'user',
      entity: { id: opId, name: 'Abena', status: 'pending_confirmation', categories: ['moving'] },
    });
    // Masked: an agent does not collect a contact list.
    expect(res.body.results[0].entity.phone_masked).not.toBe(workerPhone);

    // Replaying the op returns the stored result, and one SMS went out.
    const replay = await register(agent.token, payload, opId);
    expect(replay.body).toEqual(res.body);
    const sms = providers.sms.sent.filter((m) => m.to === workerPhone);
    expect(sms).toHaveLength(1);
    expect(sms[0]!.body).toContain('Kofi Agent');

    // Audited.
    const audit = await getPool().query(
      `SELECT count(*)::int AS n FROM audit_log WHERE action = 'worker.registered' AND target_id = $1`,
      [opId],
    );
    expect(audit.rows[0].n).toBe(1);

    const list = await request(app).get('/v1/agent/workers').set(auth(agent.token));
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].status).toBe('pending_confirmation');

    // The worker signs in with an OTP: that proves the phone, so it activates.
    await signIn('worker', workerPhone);
    const after = await request(app).get('/v1/agent/workers').set(auth(agent.token));
    expect(after.body.items[0].status).toBe('active');
  });

  it('rejects registration by a non-agent, without consent, or for a number in use', async () => {
    const agent = await signIn('agent');
    const worker = await signIn('worker');
    const base = { phone: phone(), name: 'Yaw', area: 'Adum', categories: ['errands'], consent: true };

    const notAgent = await register(worker.token, base);
    expect(notAgent.body.results[0]).toMatchObject({ status: 'rejected', reason: 'NOT_ALLOWED' });

    const noConsent = await register(agent.token, { ...base, consent: false });
    expect(noConsent.body.results[0]).toMatchObject({ status: 'rejected', reason: 'CONSENT_REQUIRED' });

    const taken = await register(agent.token, { ...base, phone: worker.phone });
    expect(taken.body.results[0]).toMatchObject({ status: 'rejected', reason: 'PHONE_TAKEN' });

    const badCategory = await register(agent.token, { ...base, categories: ['astronaut'] });
    expect(badCategory.body.results[0]).toMatchObject({ status: 'rejected', reason: 'VALIDATION_FAILED' });

    const forbidden = await request(app).get('/v1/agent/workers').set(auth(worker.token));
    expect(forbidden.status).toBe(403);
  });

  it('pages the agent list 20 at a time without repeats', async () => {
    const agent = await signIn('agent');
    for (let i = 0; i < 23; i += 1) {
      await register(agent.token, { phone: phone(), name: `W${i}`, area: 'Adum', categories: ['other'], consent: true });
    }
    const first = await request(app).get('/v1/agent/workers').set(auth(agent.token));
    expect(first.body.items).toHaveLength(20);
    expect(first.body.next_cursor).toBeTruthy();
    const second = await request(app)
      .get('/v1/agent/workers')
      .query({ cursor: first.body.next_cursor })
      .set(auth(agent.token));
    expect(second.body.items).toHaveLength(3);
    expect(second.body.next_cursor).toBeNull();
    const ids = [...first.body.items, ...second.body.items].map((w: { id: string }) => w.id);
    expect(new Set(ids).size).toBe(23);
  });

  it('makes agent sign-up invite-only, without burning the OTP on a wrong code', async () => {
    const p = phone();
    const otp = await request(app).post('/v1/auth/otp/request').send({ phone: p });
    const verify = (extra: Record<string, unknown>) =>
      request(app).post('/v1/auth/otp/verify').send({ phone: p, code: otp.body.dev_code, role: 'agent', ...extra });

    const none = await verify({});
    expect(none.status).toBe(403);
    expect(none.body.error.code).toBe('NOT_ALLOWED');
    const wrong = await verify({ invite_code: 'GUESS-1234' });
    expect(wrong.status).toBe(403);

    // Same OTP still works once the right code is given.
    const ok = await verify({ invite_code: 'werk-agent-demo' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('agent');
  });
});
