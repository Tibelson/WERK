import { getPool, withTransaction, type Tx } from '../platform/db/pool.ts';
import * as jobs from '../modules/jobs/index.ts';

/** Wipe every table between tests, keeping the schema. */
export async function truncateAll(): Promise<void> {
  await getPool().query(`
    TRUNCATE otp_request_limits, consumed_refresh_tokens, sync_ops, notification_log, ratings, payment_events, reports, completions,
             agreements, applications, jobs, verifications, otp_codes, audit_log,
             worker_profiles, poster_profiles, users
    RESTART IDENTITY CASCADE
  `);
}

let seq = 0;
/** Unique Ghana phone number per call, so fixtures never collide. */
export function nextPhone(): string {
  seq += 1;
  return `+233${String(240000000 + seq).padStart(9, '0')}`;
}

export async function makeUser(
  tx: Tx,
  opts: { role?: 'worker' | 'poster' | 'agent' | 'admin'; tier?: string; name?: string } = {},
): Promise<{ id: string; phone: string }> {
  const phone = nextPhone();
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO users (phone, name, role, verification_tier)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [phone, opts.name ?? 'Test User', opts.role ?? 'worker', opts.tier ?? 'phone'],
  );
  return { id: rows[0]!.id, phone };
}

/** A poster with an open job. Defaults to a realistic weekend waiter shift. */
export async function makeJob(
  tx: Tx,
  opts: { posterId: string; slots?: number; pay?: number; requiresVerified?: boolean } = {
    posterId: '',
  },
): Promise<{ id: string; short_code: string }> {
  const job = await jobs.postJob(tx, {
    posterId: opts.posterId,
    title: 'Weekend waiter',
    category: 'hospitality',
    payAmountPesewas: opts.pay ?? 8000,
    payUnit: 'shift',
    area: 'Adum',
    landmark: 'Behind Adum post office',
    startsAt: new Date(Date.now() + 86_400_000),
    slots: opts.slots ?? 1,
    requiresVerifiedWorker: opts.requiresVerified ?? false,
  });
  return { id: job.id, short_code: job.short_code };
}

export { withTransaction };
