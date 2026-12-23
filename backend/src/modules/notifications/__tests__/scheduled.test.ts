import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import { up } from '../../../platform/db/migrate.ts';
import { getPool, closePool, withTransaction } from '../../../platform/db/pool.ts';
import { makeUser, makeJob, truncateAll } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import { resetConfig } from '../../../platform/config.ts';
import * as jobs from '../../jobs/index.ts';
import * as tasks from '../../tasks/index.ts';
import * as identity from '../../identity/index.ts';
import { runScheduledNotifications } from '../index.ts';

const hour = 3_600_000;
const base = new Date('2030-01-02T22:30:00Z');
describe('durable scheduled notifications', () => {
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);

  async function agreement(starts: number, duration: number | null = 60) {
    return withTransaction(async (tx) => {
      const worker = await makeUser(tx);
      const poster = await makeUser(tx, { role: 'poster' });
      const job = await makeJob(tx, { posterId: poster.id });
      const application = await jobs.applyToJob(tx, {
        applicationId: crypto.randomUUID(),
        jobId: job.id,
        workerId: worker.id,
        workerTier: 'phone',
      });
      const a = await jobs.acceptApplicant(tx, {
        applicationId: application.id,
        posterId: poster.id,
      });
      await tx.query('UPDATE agreements SET starts_at = $2, duration_minutes = $3 WHERE id = $1', [
        a.id,
        new Date(base.getTime() + starts),
        duration,
      ]);
      return { a, worker, poster, job };
    });
  }
  const run = (providers: ReturnType<typeof createFakeProviders>, offset = 0) =>
    runScheduledNotifications(withTransaction, providers, () => new Date(base.getTime() + offset));

  it('reminds only the worker at the 2h boundary, including a next-day start, once across ticks', async () => {
    const due = await agreement(2 * hour, null);
    await agreement(2 * hour + 1);
    await agreement(0);
    const providers = createFakeProviders();
    expect(await run(providers)).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(providers.sms.sent[0]!.to).toBe(due.worker.phone);
    expect(providers.sms.sent[0]!.body).toContain('03 Jan');
    expect(providers.sms.sent[0]!.body).toContain(due.a.short_code);
    expect(await run(providers)).toEqual({ sent: 0, failed: 0, skipped: 0 });
  });

  it('prompts each unconfirmed side 48h after the end, not after the start; unknown durations are skipped', async () => {
    const due = await agreement(-49 * hour);
    await agreement(-49 * hour + 1);
    await agreement(-50 * hour, null);
    await agreement(-169 * hour); // beyond 7-day prompt window
    const providers = createFakeProviders();
    expect((await run(providers)).sent).toBe(2);
    expect(providers.sms.sent.map((m) => m.to).sort()).toEqual(
      [due.worker.phone, due.poster.phone].sort(),
    );
    expect(providers.sms.sent.find((m) => m.to === due.worker.phone)!.body).toContain('option 3');
    expect(providers.sms.sent.find((m) => m.to === due.poster.phone)!.body).toContain(
      'web or in the app',
    );
  });

  it('skips a retry when the recipient has deleted their account', async () => {
    const due = await agreement(hour);
    const providers = createFakeProviders();
    providers.sms.failNext = true;
    expect((await run(providers)).failed).toBe(1);
    await withTransaction((tx) => identity.eraseAccount(tx, { userId: due.worker.id }));
    expect((await run(providers, 60_000)).skipped).toBe(1);
    expect(providers.sms.sent).toHaveLength(0);
  });

  it('skips confirmed recipients, cancelled jobs and disputed agreements', async () => {
    const partial = await agreement(-49 * hour);
    await withTransaction((tx) =>
      tasks.confirmDone(tx, {
        agreementId: partial.a.id,
        actorId: partial.worker.id,
        workerId: partial.worker.id,
        posterId: partial.poster.id,
      }),
    );
    const cancelled = await agreement(hour);
    await getPool().query("UPDATE jobs SET status='cancelled' WHERE id=$1", [cancelled.job.id]);
    const dispute = await agreement(-49 * hour);
    await withTransaction((tx) =>
      tasks.openReport(tx, {
        reportId: crypto.randomUUID(),
        agreementId: dispute.a.id,
        workerId: dispute.worker.id,
        posterId: dispute.poster.id,
        reporterId: dispute.worker.id,
        type: 'unsafe',
      }),
    );
    const providers = createFakeProviders();
    expect((await run(providers)).sent).toBe(1);
    expect(providers.sms.sent[0]!.to).toBe(partial.poster.phone);
  });

  it('retries failures with backoff, logs only safe reason codes, and does not change the agreement', async () => {
    const { a } = await agreement(hour);
    const providers = createFakeProviders();
    providers.sms.failNext = true;
    expect((await run(providers)).failed).toBe(1);
    expect((await run(providers, 59_999)).sent).toBe(0);
    expect((await run(providers, 60_000)).sent).toBe(1);
    await run(providers, 120_000);
    expect(providers.sms.sent).toHaveLength(1);
    const { rows } = await getPool().query('SELECT status, attempts FROM notification_log');
    expect(rows).toEqual([{ status: 'sent', attempts: 2 }]);
    expect(await withTransaction((tx) => jobs.getAgreement(tx, a.id))).not.toBeNull();
  });

  it('stops after five failed attempts and never stores the provider error text', async () => {
    await agreement(2 * hour);
    const providers = createFakeProviders();
    providers.sms.send = async () => {
      throw new Error('secret phone +233240000001 and OTP 123456');
    };
    for (const minute of [0, 1, 3, 7, 15, 31]) await run(providers, minute * 60_000);
    const { rows } = await getPool().query(
      'SELECT status, attempts, failure_reason FROM notification_log',
    );
    expect(rows).toEqual([{ status: 'failed', attempts: 5, failure_reason: 'provider_failure' }]);
  });

  it('rechecks cancellation before retrying and expires late reminders', async () => {
    const due = await agreement(hour);
    const providers = createFakeProviders();
    providers.sms.failNext = true;
    await run(providers);
    await getPool().query("UPDATE jobs SET status='cancelled' WHERE id=$1", [due.job.id]);
    expect((await run(providers, 60_000)).skipped).toBe(1);
    expect(providers.sms.sent).toHaveLength(0);
    await truncateAll();
    await agreement(hour);
    providers.sms.failNext = true;
    await run(providers);
    await run(providers, hour);
    expect(providers.sms.sent).toHaveLength(0);
    const { rows } = await getPool().query('SELECT status, failure_reason FROM notification_log');
    expect(rows).toEqual([{ status: 'failed', failure_reason: 'expired_or_exhausted' }]);
  });

  it('two scheduler instances claim the same event only once', async () => {
    await agreement(hour);
    const providers = createFakeProviders();
    await Promise.all([run(providers), run(providers)]);
    expect(providers.sms.sent).toHaveLength(1);
  });

  it('recovers an abandoned lease after a restart', async () => {
    const due = await agreement(hour);
    await getPool().query(
      `INSERT INTO scheduled_notifications
        (agreement_id,recipient_id,kind,due_at,expires_at,next_attempt_at,status,attempts,lease_token,lease_until)
       VALUES ($1,$2,'job_reminder',$3,$4,$3,'sending',1,gen_random_uuid(),$3)`,
      [due.a.id, due.worker.id, new Date(base.getTime() - hour), new Date(base.getTime() + hour)],
    );
    const providers = createFakeProviders();
    expect((await run(providers)).sent).toBe(1);
    const { rows } = await getPool().query('SELECT attempts FROM notification_log');
    expect(rows[0].attempts).toBe(2);
  });

  it('calls the SMS provider outside transactions and keeps messages in one GSM-7 segment', async () => {
    await agreement(hour);
    await agreement(-49 * hour);
    const providers = createFakeProviders();
    const messages: string[] = [];
    let inTransaction = false;
    const previousCode = process.env.USSD_CODE;
    process.env.USSD_CODE = '*123456789012345678#';
    resetConfig();
    providers.sms.send = async (message) => {
      expect(inTransaction).toBe(false);
      messages.push(message.body);
      return { id: 'test' };
    };
    try {
      await runScheduledNotifications(
        async (fn) => {
          inTransaction = true;
          try {
            return await withTransaction(fn);
          } finally {
            inTransaction = false;
          }
        },
        providers,
        () => base,
      );
      expect(messages).toHaveLength(3);
      for (const body of messages) {
        expect(body.length).toBeLessThanOrEqual(160);
        expect(body).toMatch(/^[A-Za-z0-9 .,?:*#-]+$/);
      }
    } finally {
      if (previousCode === undefined) delete process.env.USSD_CODE;
      else process.env.USSD_CODE = previousCode;
      resetConfig();
    }
  });
});
