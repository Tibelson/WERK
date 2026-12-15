import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import { loadConfig } from '../../../platform/config.ts';

/**
 * The three sign-in holes found by the threat model (docs/threat-model.md),
 * each proven closed by trying to break it.
 */
describe('sign-in security', () => {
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

  const phone = () => `+23327${String(1_000_000 + (n += 1) + Math.floor(Math.random() * 900) * 1000).slice(-7)}`;
  const requestCode = (p: string) => request(app).post('/v1/auth/otp/request').send({ phone: p });
  const verify = (p: string, code: string, extra: Record<string, unknown> = {}) =>
    request(app).post('/v1/auth/otp/verify').send({ phone: p, code, ...extra });

  it('sends the sign-in code by SMS to the number being proven', async () => {
    const p = phone();
    const res = await requestCode(p);
    expect(res.status).toBe(202);

    const sms = providers.sms.sent.filter((m) => m.to === p);
    expect(sms).toHaveLength(1);
    expect(sms[0]!.body).toContain(res.body.dev_code);
    expect(sms[0]!.body.length).toBeLessThanOrEqual(160);
    // OTPs never go to push, even for a user with a registered device.
    expect(providers.push.sent).toHaveLength(0);
    // The log records the send, never the body.
    const log = await getPool().query(`SELECT template, status FROM notification_log WHERE template = 'otp'`);
    expect(log.rows).toEqual([{ template: 'otp', status: 'sent' }]);
  });

  it('still answers 202 when the SMS provider is down (no account enumeration)', async () => {
    providers.sms.failNext = true;
    const res = await requestCode(phone());
    expect(res.status).toBe(202);
  });

  it('counts wrong codes, so the attempt cap actually locks the code', async () => {
    const p = phone();
    const { body } = await requestCode(p);
    const wrong = body.dev_code === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i += 1) {
      const res = await verify(p, wrong);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('OTP_INVALID');
    }
    const stored = await getPool().query('SELECT attempts FROM otp_codes WHERE phone = $1', [p]);
    expect(stored.rows[0].attempts).toBe(5);

    // Even the right code is refused once the cap is reached.
    const locked = await verify(p, body.dev_code);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('RATE_LIMITED');
  });

  it('counts wrong agent invite codes as attempts', async () => {
    const p = phone();
    const { body } = await requestCode(p);
    for (let i = 0; i < 5; i += 1) {
      const res = await verify(p, body.dev_code, { role: 'agent', invite_code: `GUESS-${i}` });
      expect(res.status).toBe(403);
    }
    const locked = await verify(p, body.dev_code, { role: 'agent', invite_code: 'WERK-AGENT-DEMO' });
    expect(locked.status).toBe(429);
  });

  it('a correct code still works after a wrong one', async () => {
    const p = phone();
    const { body } = await requestCode(p);
    await verify(p, body.dev_code === '000000' ? '111111' : '000000');
    const ok = await verify(p, body.dev_code);
    expect(ok.status).toBe(200);
  });
});

describe('production configuration', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'x'.repeat(40) };
  const safe = {
    ...base,
    NODE_ENV: 'production',
    USSD_CALLBACK_KEY: 'a-real-callback-key-123',
    STORAGE_SECRET: 'a-real-storage-secret-0123456789',
    SMS_PROVIDER: 'africastalking',
    AT_API_KEY: 'atsk_test',
  };

  it('treats an unset NODE_ENV as production, and refuses the development defaults', () => {
    expect(() => loadConfig({ ...base })).toThrow(/Refusing to start in production/);
  });

  it('names every unsafe setting', () => {
    let message = '';
    try {
      loadConfig({ ...base, NODE_ENV: 'production', JWT_SECRET: 'sixteen-chars-ok' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toMatch(/USSD_CALLBACK_KEY/);
    expect(message).toMatch(/STORAGE_SECRET/);
    expect(message).toMatch(/JWT_SECRET/);
    expect(message).toMatch(/SMS_PROVIDER is fake/);
  });

  it('starts with real secrets and a real SMS provider', () => {
    expect(loadConfig(safe).NODE_ENV).toBe('production');
    expect(() => loadConfig({ ...safe, AT_API_KEY: undefined })).toThrow(/AT_API_KEY/);
  });

  it('keeps the development defaults working when development is explicit', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).SMS_PROVIDER).toBe('fake');
  });
});
