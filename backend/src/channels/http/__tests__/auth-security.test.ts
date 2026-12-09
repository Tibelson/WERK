import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../app.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { resetConfig } from '../../../platform/config.ts';
import { nextPhone, truncateAll } from '../../../test/db.ts';

describe('sign-in delivery and abuse controls', () => {
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);
  const setup = () => {
    const providers = createFakeProviders();
    return { providers, app: createApp(providers) };
  };

  it('sends the OTP through the provider and stores only its hash', async () => {
    const { app, providers } = setup();
    const phone = nextPhone();
    const res = await request(app).post('/v1/auth/otp/request').send({ phone });
    expect(res.status).toBe(202);
    expect(providers.sms.sent).toHaveLength(1);
    expect(providers.sms.sent[0]!.body).toContain(res.body.dev_code);
    const { rows } = await getPool().query('SELECT code_hash FROM otp_codes');
    expect(rows[0].code_hash).not.toBe(res.body.dev_code);
    expect(Object.keys(res.body).sort()).toEqual(['dev_code', 'retry_after_seconds']);
  });

  it('delivers in production without returning a development code', async () => {
    const previous = process.env.NODE_ENV;
    const previousSecrets = [
      process.env.JWT_SECRET,
      process.env.STORAGE_SECRET,
      process.env.USSD_CALLBACK_KEY,
    ];
    process.env.JWT_SECRET = 'production-test-jwt-secret-at-least-32-characters';
    process.env.STORAGE_SECRET = 'production-test-storage-secret-at-least-32-characters';
    process.env.USSD_CALLBACK_KEY = 'production-test-callback-secret';
    process.env.NODE_ENV = 'production';
    resetConfig();
    try {
      const { app, providers } = setup();
      const phone = nextPhone();
      const res = await request(app).post('/v1/auth/otp/request').send({ phone });
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ retry_after_seconds: 60 });
      const code = providers.sms.sent[0]!.body.match(/\b\d{6}\b/)![0];
      expect((await request(app).post('/v1/auth/otp/verify').send({ phone, code })).status).toBe(
        200,
      );
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
      for (const [i, key] of ['JWT_SECRET', 'STORAGE_SECRET', 'USSD_CALLBACK_KEY'].entries()) {
        const value = previousSecrets[i];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      resetConfig();
    }
  });

  it('retries a transient failure and returns a safe 503 for a persistent outage, invalidating the code', async () => {
    const { app, providers } = setup();
    providers.sms.failNext = true;
    expect(
      (await request(app).post('/v1/auth/otp/request').send({ phone: nextPhone() })).status,
    ).toBe(202);
    expect(providers.sms.sent).toHaveLength(1);
    let capturedCode = '';
    const phone = nextPhone();
    providers.sms.send = async (message) => {
      capturedCode = message.body.match(/\b\d{6}\b/)![0];
      throw new Error(`provider exposed ${phone} ${capturedCode}`);
    };
    const res = await request(app).post('/v1/auth/otp/request').send({ phone });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SMS_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain(phone);
    expect(JSON.stringify(res.body)).not.toContain(capturedCode);
    expect(
      (await request(app).post('/v1/auth/otp/verify').send({ phone, code: capturedCode })).status,
    ).toBe(401);
  });

  it('persists wrong-code attempts and refuses even the correct code after the cap', async () => {
    const { app } = setup();
    const phone = nextPhone();
    const res = await request(app).post('/v1/auth/otp/request').send({ phone });
    const code = res.body.dev_code as string;
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i += 1) {
      expect(
        (await request(app).post('/v1/auth/otp/verify').send({ phone, code: wrong })).status,
      ).toBe(401);
    }
    expect((await request(app).post('/v1/auth/otp/verify').send({ phone, code })).status).toBe(429);
    const { rows } = await getPool().query('SELECT attempts FROM otp_codes WHERE phone=$1', [
      phone,
    ]);
    expect(rows[0].attempts).toBe(5);
  });

  it('a code is single use under concurrent verification and remains used afterwards', async () => {
    const { app } = setup();
    const phone = nextPhone();
    const res = await request(app).post('/v1/auth/otp/request').send({ phone });
    const body = { phone, code: res.body.dev_code };
    const results = await Promise.all(
      [0, 1].map(() => request(app).post('/v1/auth/otp/verify').send(body)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await request(app).post('/v1/auth/otp/verify').send(body)).status).toBe(401);
  });

  it('a resend consumes the old challenge and expired challenges cannot sign in', async () => {
    const { app } = setup();
    const phone = nextPhone();
    await request(app).post('/v1/auth/otp/request').send({ phone });
    const second = await request(app).post('/v1/auth/otp/request').send({ phone });
    const { rows } = await getPool().query(
      'SELECT count(*)::int AS n FROM otp_codes WHERE phone=$1 AND consumed_at IS NULL',
      [phone],
    );
    expect(rows[0].n).toBe(1);
    await getPool().query(
      "UPDATE otp_codes SET expires_at=now()-interval '1 second' WHERE phone=$1",
      [phone],
    );
    expect(
      (await request(app).post('/v1/auth/otp/verify').send({ phone, code: second.body.dev_code }))
        .status,
    ).toBe(401);
  });

  it('serialises concurrent phone requests so no more than five codes can be sent', async () => {
    const { app, providers } = setup();
    const phone = nextPhone();
    const res = await Promise.all(
      Array.from({ length: 6 }, () => request(app).post('/v1/auth/otp/request').send({ phone })),
    );
    expect(res.filter((r) => r.status === 202)).toHaveLength(5);
    expect(res.filter((r) => r.status === 429)).toHaveLength(1);
    expect(providers.sms.sent).toHaveLength(5);
  });

  it('limits requests across phone numbers by IP and ignores spoofed forwarding headers by default', async () => {
    const previous = process.env.OTP_IP_MAX_REQUESTS;
    process.env.OTP_IP_MAX_REQUESTS = '2';
    resetConfig();
    try {
      const { app, providers } = setup();
      for (let i = 0; i < 3; i += 1) {
        const res = await request(app)
          .post('/v1/auth/otp/request')
          .set('X-Forwarded-For', `192.0.2.${i}`)
          .send({ phone: nextPhone() });
        expect(res.status).toBe(i === 2 ? 429 : 202);
      }
      expect(providers.sms.sent).toHaveLength(2);
      const { rows } = await getPool().query('SELECT key_hash FROM otp_request_limits');
      expect(rows).toHaveLength(1);
      expect(rows[0].key_hash).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      if (previous === undefined) delete process.env.OTP_IP_MAX_REQUESTS;
      else process.env.OTP_IP_MAX_REQUESTS = previous;
      resetConfig();
    }
  });

  it('refresh rotation is single use, including simultaneous requests within the same second', async () => {
    const { app } = setup();
    const phone = nextPhone();
    const otp = await request(app).post('/v1/auth/otp/request').send({ phone });
    const login = await request(app)
      .post('/v1/auth/otp/verify')
      .send({ phone, code: otp.body.dev_code });
    const original = login.body.refresh_token;
    const results = await Promise.all(
      [0, 1].map(() =>
        request(app).post('/v1/auth/token/refresh').send({ refresh_token: original }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    const next = results.find((r) => r.status === 200)!.body.refresh_token;
    expect(next).not.toBe(original);
    expect(
      (await request(app).post('/v1/auth/token/refresh').send({ refresh_token: next })).status,
    ).toBe(200);
    const { rows } = await getPool().query('SELECT token_hash FROM consumed_refresh_tokens');
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => /^[a-f0-9]{64}$/.test(r.token_hash))).toBe(true);
  });
});
