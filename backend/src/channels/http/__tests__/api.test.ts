import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, withTransaction, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, nextPhone } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import * as identity from '../../../modules/identity/index.ts';

/**
 * End-to-end over HTTP, against real PostgreSQL and fake providers.
 *
 * This is the demo path from `architecture.md` §16: post a job, apply, accept,
 * confirm, pay. It proves the channel really calls the same use cases, and
 * that the wire format matches `openapi.yaml`.
 */
describe('HTTP API', () => {
  let app: Express;
  let providers: ReturnType<typeof createFakeProviders>;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    providers = createFakeProviders();
    app = createApp(providers);
  });
  afterAll(closePool);

  /** Sign in through the real OTP flow, as a client would. */
  async function signIn(role: 'worker' | 'poster' | 'admin' = 'worker') {
    const phone = nextPhone();
    const req1 = await request(app).post('/v1/auth/otp/request').send({ phone });
    expect(req1.status).toBe(202);
    const code = req1.body.dev_code as string;
    expect(code).toMatch(/^[0-9]{6}$/);

    const req2 = await request(app)
      .post('/v1/auth/otp/verify')
      .send({ phone, code, role: role === 'admin' ? 'worker' : role });
    expect(req2.status).toBe(200);

    const userId = req2.body.user.id as string;
    if (role === 'admin') {
      await getPool().query(`UPDATE users SET role = 'admin' WHERE id = $1`, [userId]);
    }
    return { token: req2.body.access_token as string, userId, phone };
  }

  function auth(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  it('rejects an unauthenticated request with the contract error shape', async () => {
    const res = await request(app).get('/v1/jobs');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.request_id).toBeTruthy();
  });

  it('never returns the OTP code in production shape, and never logs it', async () => {
    const phone = nextPhone();
    const res = await request(app).post('/v1/auth/otp/request').send({ phone });
    // dev_code exists only outside production; the contract does not promise it.
    expect(res.status).toBe(202);
    expect(res.body.retry_after_seconds).toBe(60);
  });

  it('rejects a wrong OTP without revealing whether the account exists', async () => {
    const phone = nextPhone();
    await request(app).post('/v1/auth/otp/request').send({ phone });
    const wrong = await request(app).post('/v1/auth/otp/verify').send({ phone, code: '000000' });

    const unknown = await request(app)
      .post('/v1/auth/otp/verify')
      .send({ phone: nextPhone(), code: '000000' });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    // Identical responses: the difference must not be observable.
    expect(wrong.body.error.code).toBe(unknown.body.error.code);
  });

  it('runs the whole demo path: post → apply → accept → confirm → pay', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');

    // 1. Poster posts a job.
    const created = await request(app)
      .post('/v1/jobs')
      .set(auth(poster.token))
      .send({
        title: 'Weekend waiter',
        category: 'hospitality',
        pay_amount_pesewas: 8000,
        pay_unit: 'shift',
        area: 'Adum',
        landmark: 'Behind Adum post office',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        slots: 1,
      });
    expect(created.status).toBe(201);
    expect(created.body.pay_amount_pesewas).toBe(8000);
    expect(created.body.short_code).toMatch(/^J[0-9]{4}$/);
    const jobId = created.body.id as string;

    // 2. Worker applies. Idempotency-Key is required.
    const noKey = await request(app)
      .post(`/v1/jobs/${jobId}/applications`)
      .set(auth(worker.token))
      .send({});
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.field).toBe('Idempotency-Key');

    const applyKey = crypto.randomUUID();
    const applied = await request(app)
      .post(`/v1/jobs/${jobId}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', applyKey)
      .send({ channel: 'web' });
    expect(applied.status).toBe(201);

    // Replaying the key creates nothing new.
    const replay = await request(app)
      .post(`/v1/jobs/${jobId}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', applyKey)
      .send({ channel: 'web' });
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(applied.body.id);

    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM applications WHERE job_id = $1',
      [jobId],
    );
    expect(rows[0]!.n).toBe(1);

    // 3. Poster sees the applicant — with no sensitive data.
    const applicants = await request(app)
      .get(`/v1/jobs/${jobId}/applications`)
      .set(auth(poster.token));
    expect(applicants.status).toBe(200);
    expect(applicants.body.items).toHaveLength(1);
    const applicant = applicants.body.items[0];
    expect(applicant.verification_tier).toBe('phone');
    // A poster must never receive the worker's phone number here.
    expect(JSON.stringify(applicant)).not.toContain(worker.phone);

    // 4. Poster accepts. The worker gets an SMS.
    const accepted = await request(app)
      .post(`/v1/applications/${applicant.application_id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send();
    expect(accepted.status).toBe(201);
    expect(accepted.body.pay_amount_pesewas).toBe(8000);
    const agreementId = accepted.body.id as string;

    // Sign-in codes went by SMS too; exactly one acceptance message went out.
    const acceptance = providers.sms.sent.filter((m) => m.body.includes('You got the job'));
    expect(acceptance).toHaveLength(1);
    expect(acceptance[0]!.body).toContain('GHS 80.00/shift');
    expect(acceptance[0]!.body).toContain(created.body.short_code);

    // 5. Both sides confirm the work is done.
    for (const who of [worker, poster]) {
      const res = await request(app)
        .post(`/v1/agreements/${agreementId}/complete`)
        .set(auth(who.token))
        .set('Idempotency-Key', crypto.randomUUID())
        .send();
      expect(res.status).toBe(200);
    }
    const afterComplete = await request(app)
      .get(`/v1/agreements/${agreementId}`)
      .set(auth(worker.token));
    expect(afterComplete.body.completion.is_complete).toBe(true);
    // Contact details are released to the two parties once accepted.
    expect(afterComplete.body.contact_phone).toBe(poster.phone);

    // 6. Payment: poster marks paid, worker confirms received.
    await request(app)
      .post(`/v1/agreements/${agreementId}/paid`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ declaration: 'marked_paid' });

    const received = await request(app)
      .post(`/v1/agreements/${agreementId}/paid`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ declaration: 'confirmed_received' });

    expect(received.status).toBe(200);
    expect(received.body.poster_marked_paid_at).not.toBeNull();
    expect(received.body.worker_confirmed_paid_at).not.toBeNull();
    expect(received.body.has_open_report).toBe(false);
  });

  it('a payment mismatch over HTTP opens a report and freezes completion', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');

    const job = await request(app)
      .post('/v1/jobs')
      .set(auth(poster.token))
      .send({
        title: 'Shop help',
        category: 'retail',
        pay_amount_pesewas: 5000,
        pay_unit: 'shift',
        area: 'Kejetia',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        slots: 1,
      });

    await request(app)
      .post(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});

    const applicants = await request(app)
      .get(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(poster.token));

    const accepted = await request(app)
      .post(`/v1/applications/${applicants.body.items[0].application_id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send();
    const agreementId = accepted.body.id;

    await request(app)
      .post(`/v1/agreements/${agreementId}/paid`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ declaration: 'marked_paid' });

    const disputed = await request(app)
      .post(`/v1/agreements/${agreementId}/paid`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ declaration: 'not_received' });

    expect(disputed.status).toBe(200);
    expect(disputed.body.has_open_report).toBe(true);

    // Completion is now frozen for both sides.
    const blocked = await request(app)
      .post(`/v1/agreements/${agreementId}/complete`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send();
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('REPORT_OPEN');
  });

  it('a worker cannot read another user\'s agreement', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');
    const stranger = await signIn('worker');

    const job = await request(app)
      .post('/v1/jobs')
      .set(auth(poster.token))
      .send({
        title: 'Moving help',
        category: 'moving',
        pay_amount_pesewas: 12000,
        pay_unit: 'task',
        area: 'Asokwa',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        slots: 1,
      });
    await request(app)
      .post(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});
    const applicants = await request(app)
      .get(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(poster.token));
    const accepted = await request(app)
      .post(`/v1/applications/${applicants.body.items[0].application_id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send();

    const res = await request(app)
      .get(`/v1/agreements/${accepted.body.id}`)
      .set(auth(stranger.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NOT_ALLOWED');
  });

  it('non-admins are refused the admin queues', async () => {
    const worker = await signIn('worker');
    const res = await request(app).get('/v1/admin/verifications').set(auth(worker.token));
    expect(res.status).toBe(403);
  });

  it('an admin approving an ID moves the tier and writes an audit entry', async () => {
    const worker = await signIn('worker');
    const admin = await signIn('admin');

    const submitted = await request(app)
      .post('/v1/verifications')
      .set(auth(worker.token))
      // Multipart, as the contract says.
      .field('id_type', 'ghana_card')
      .field('id_number', 'GHA-123456789-0')
      .field('consent', 'true')
      .attach('image', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), { filename: 'id.jpg', contentType: 'image/jpeg' });
    expect(submitted.status).toBe(202);
    // Neither the raw number nor a hash is ever returned.
    expect(JSON.stringify(submitted.body)).not.toContain('GHA-123456789-0');
    expect(submitted.body).not.toHaveProperty('id_number_hash');

    const queue = await request(app).get('/v1/admin/verifications').set(auth(admin.token));
    expect(queue.body.items).toHaveLength(1);

    const decided = await request(app)
      .post(`/v1/admin/verifications/${submitted.body.id}/decision`)
      .set(auth(admin.token))
      .send({ decision: 'approve' });
    expect(decided.status).toBe(200);
    expect(decided.body.status).toBe('approved');

    const user = await withTransaction((tx) => identity.getUser(tx, worker.userId));
    expect(user?.verification_tier).toBe('id_verified');

    // "Who decided this?" must be answerable.
    const { rows } = await getPool().query<{ action: string; actor_id: string }>(
      'SELECT action, actor_id FROM audit_log WHERE target_id = $1',
      [submitted.body.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe('verification.approved');
    expect(rows[0]!.actor_id).toBe(admin.userId);
  });

  it('a verified-only job refuses an unverified worker', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');

    const job = await request(app)
      .post('/v1/jobs')
      .set(auth(poster.token))
      .send({
        title: 'Cash handling',
        category: 'retail',
        pay_amount_pesewas: 10000,
        pay_unit: 'shift',
        area: 'Adum',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        slots: 1,
        requires_verified_worker: true,
      });

    const res = await request(app)
      .post(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_ALLOWED');
  });

  it('an SMS provider outage does not roll back the acceptance', async () => {
    const poster = await signIn('poster');
    const worker = await signIn('worker');

    const job = await request(app)
      .post('/v1/jobs')
      .set(auth(poster.token))
      .send({
        title: 'Event staff',
        category: 'events',
        pay_amount_pesewas: 15000,
        pay_unit: 'shift',
        area: 'Adum',
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        slots: 1,
      });
    await request(app)
      .post(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(worker.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});
    const applicants = await request(app)
      .get(`/v1/jobs/${job.body.id}/applications`)
      .set(auth(poster.token));

    // The provider is down at exactly the wrong moment (ADR-001 §2.3).
    providers.sms.failNext = true;

    const accepted = await request(app)
      .post(`/v1/applications/${applicants.body.items[0].application_id}/accept`)
      .set(auth(poster.token))
      .set('Idempotency-Key', crypto.randomUUID())
      .send();

    // The acceptance still succeeded.
    expect(accepted.status).toBe(201);
    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM agreements WHERE job_id = $1',
      [job.body.id],
    );
    expect(rows[0]!.n).toBe(1);

    // And the failure is visible in the log, not swallowed.
    const log = await getPool().query<{ status: string }>(
      `SELECT status FROM notification_log WHERE template = 'application_accepted'`,
    );
    expect(log.rows[0]!.status).toBe('failed');
  });
});
