import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { getPool, closePool, withTransaction } from '../../../platform/db/pool.ts';
import { up } from '../../../platform/db/migrate.ts';
import { truncateAll, makeUser, makeJob } from '../../../test/db.ts';
import * as jobs from '../index.ts';
import { SlotsFull } from '../../../platform/errors.ts';

/**
 * MANDATORY TEST 1 (rules/testing.md): accept N+1 applicants concurrently on a
 * job with N slots → exactly N accepted.
 *
 * Runs against real PostgreSQL. This cannot be proved with a mocked database:
 * the guarantee comes from `SELECT ... FOR UPDATE` serialising concurrent
 * transactions, which only a real engine does.
 */
describe('slot limit under concurrency', () => {
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);

  async function setup(slots: number, workerCount: number) {
    return withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const job = await makeJob(tx, { posterId: poster.id, slots });
      const applications: string[] = [];
      for (let i = 0; i < workerCount; i++) {
        const worker = await makeUser(tx, { role: 'worker' });
        const app = await jobs.applyToJob(tx, {
          applicationId: crypto.randomUUID(),
          jobId: job.id,
          workerId: worker.id,
          workerTier: 'phone',
        });
        applications.push(app.id);
      }
      return { posterId: poster.id, jobId: job.id, applications };
    });
  }

  async function acceptedCount(jobId: string): Promise<number> {
    const { rows } = await getPool().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM applications WHERE job_id = $1 AND status = 'accepted'`,
      [jobId],
    );
    return rows[0]!.n;
  }

  async function agreementCount(jobId: string): Promise<number> {
    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM agreements WHERE job_id = $1',
      [jobId],
    );
    return rows[0]!.n;
  }

  it('accepts exactly N when N+1 applicants are accepted concurrently', async () => {
    const SLOTS = 3;
    const { posterId, jobId, applications } = await setup(SLOTS, SLOTS + 1);

    // All four acceptances start together, each in its own transaction —
    // the real race, not a sequential loop.
    const results = await Promise.allSettled(
      applications.map((applicationId) =>
        withTransaction((tx) => jobs.acceptApplicant(tx, { applicationId, posterId })),
      ),
    );

    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');

    expect(ok).toHaveLength(SLOTS);
    expect(failed).toHaveLength(1);
    // The one that lost must fail for the right reason, not a deadlock or a
    // constraint violation leaking through.
    expect((failed[0] as PromiseRejectedResult).reason).toBeInstanceOf(SlotsFull);

    // Assert the count, not merely that something succeeded.
    expect(await acceptedCount(jobId)).toBe(SLOTS);
    expect(await agreementCount(jobId)).toBe(SLOTS);
  });

  it('holds under heavier contention: 1 slot, 10 simultaneous acceptances', async () => {
    const { posterId, jobId, applications } = await setup(1, 10);

    const results = await Promise.allSettled(
      applications.map((applicationId) =>
        withTransaction((tx) => jobs.acceptApplicant(tx, { applicationId, posterId })),
      ),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await acceptedCount(jobId)).toBe(1);
    expect(await agreementCount(jobId)).toBe(1);
  });

  it('closes the job once the last slot is taken, so it leaves browse', async () => {
    const { posterId, jobId, applications } = await setup(2, 2);

    for (const applicationId of applications) {
      await withTransaction((tx) => jobs.acceptApplicant(tx, { applicationId, posterId }));
    }

    const job = await withTransaction((tx) => jobs.getJob(tx, jobId));
    expect(job?.status).toBe('filled');

    const open = await withTransaction((tx) => jobs.browseJobs(tx, { limit: 50 }));
    expect(open.map((j) => j.id)).not.toContain(jobId);
  });

  it('rejects a later applicant with SLOTS_FULL once the job is full', async () => {
    const { posterId, jobId, applications } = await setup(1, 2);

    await withTransaction((tx) =>
      jobs.acceptApplicant(tx, { applicationId: applications[0]!, posterId }),
    );

    await expect(
      withTransaction((tx) =>
        jobs.acceptApplicant(tx, { applicationId: applications[1]!, posterId }),
      ),
    ).rejects.toBeInstanceOf(SlotsFull);

    expect(await acceptedCount(jobId)).toBe(1);
  });

  it('accepting the same applicant twice returns one agreement, not two', async () => {
    const { posterId, jobId, applications } = await setup(2, 1);
    const applicationId = applications[0]!;

    const first = await withTransaction((tx) =>
      jobs.acceptApplicant(tx, { applicationId, posterId }),
    );
    const second = await withTransaction((tx) =>
      jobs.acceptApplicant(tx, { applicationId, posterId }),
    );

    expect(second.id).toBe(first.id);
    expect(await agreementCount(jobId)).toBe(1);
  });

  it('freezes the terms into the agreement rather than referencing the job', async () => {
    const { posterId, applications, jobId } = await setup(1, 1);

    const agreement = await withTransaction((tx) =>
      jobs.acceptApplicant(tx, { applicationId: applications[0]!, posterId }),
    );
    expect(agreement.pay_amount_pesewas).toBe(8000);

    // Editing the job afterwards must not change the agreed terms — this is
    // the whole point of the snapshot (ADR-001 §7).
    await getPool().query('UPDATE jobs SET pay_amount_pesewas = 100, title = $2 WHERE id = $1', [
      jobId,
      'Changed later',
    ]);

    const reread = await withTransaction((tx) => jobs.getAgreement(tx, agreement.id));
    expect(reread!.pay_amount_pesewas).toBe(8000);
    expect(reread!.job_title).toBe('Weekend waiter');
  });

  it('refuses a poster accepting into someone else\'s job', async () => {
    const { applications } = await setup(1, 1);
    const stranger = await withTransaction((tx) => makeUser(tx, { role: 'poster' }));

    await expect(
      withTransaction((tx) =>
        jobs.acceptApplicant(tx, { applicationId: applications[0]!, posterId: stranger.id }),
      ),
    ).rejects.toThrow(/not your job/i);
  });
});
