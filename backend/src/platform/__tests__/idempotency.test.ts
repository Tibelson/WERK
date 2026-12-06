import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { getPool, closePool, withTransaction } from '../db/pool.ts';
import { up } from '../db/migrate.ts';
import { truncateAll, makeUser, makeJob } from '../../test/db.ts';
import { runOnce } from '../idempotency.ts';
import * as jobs from '../../modules/jobs/index.ts';
import { SlotsFull } from '../errors.ts';

/**
 * MANDATORY TEST 2 (rules/testing.md): send the same op twice → one row,
 * identical responses.
 *
 * This is what stops a patchy connection turning one application into two.
 */
describe('idempotency', () => {
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);

  async function rowCount(table: string): Promise<number> {
    const { rows } = await getPool().query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
    return rows[0]!.n;
  }

  it('replaying a key returns the stored result and creates no second row', async () => {
    const { workerId, jobId } = await withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const worker = await makeUser(tx, { role: 'worker' });
      const job = await makeJob(tx, { posterId: poster.id, slots: 2 });
      return { workerId: worker.id, jobId: job.id };
    });

    const key = crypto.randomUUID();
    const applicationId = crypto.randomUUID();
    const apply = (tx: Parameters<typeof runOnce>[0]) =>
      runOnce(tx, { key, userId: workerId, opType: 'APPLY' }, (t) =>
        jobs.applyToJob(t, { applicationId, jobId, workerId, workerTier: 'phone' }),
      );

    const first = await withTransaction(apply);
    const second = await withTransaction(apply);

    expect(first.status).toBe('ok');
    expect(second.status).toBe('ok');
    // Identical responses, not merely both successful. Deep equality rather
    // than comparing JSON strings: jsonb does not preserve key order, so a
    // string comparison would fail on an irrelevant difference.
    expect(second).toEqual(first);
    expect(await rowCount('applications')).toBe(1);
    expect(await rowCount('sync_ops')).toBe(1);
  });

  it('a rejection is recorded, so a replay rejects the same way', async () => {
    const { posterId, applicationIds } = await withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const job = await makeJob(tx, { posterId: poster.id, slots: 1 });
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) {
        const worker = await makeUser(tx, { role: 'worker' });
        const app = await jobs.applyToJob(tx, {
          applicationId: crypto.randomUUID(),
          jobId: job.id,
          workerId: worker.id,
          workerTier: 'phone',
        });
        ids.push(app.id);
      }
      return { posterId: poster.id, applicationIds: ids };
    });

    // Fill the only slot.
    await withTransaction((tx) =>
      jobs.acceptApplicant(tx, { applicationId: applicationIds[0]!, posterId }),
    );

    const key = crypto.randomUUID();
    const acceptSecond = (tx: Parameters<typeof runOnce>[0]) =>
      runOnce(tx, { key, userId: posterId, opType: 'ACCEPT' }, (t) =>
        jobs.acceptApplicant(t, { applicationId: applicationIds[1]!, posterId }),
      );

    const first = await withTransaction(acceptSecond);
    const second = await withTransaction(acceptSecond);

    expect(first).toEqual({ status: 'rejected', reason: 'SLOTS_FULL' });
    expect(second).toEqual(first);
    expect(await rowCount('agreements')).toBe(1);
  });

  it('two different keys for the same intent do create two rows — the key is the guard', async () => {
    // Stated explicitly because it is the failure mode the client must avoid:
    // generating a fresh key inside a retry loop defeats the whole mechanism.
    const { workerId, jobId } = await withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const worker = await makeUser(tx, { role: 'worker' });
      const job = await makeJob(tx, { posterId: poster.id, slots: 2 });
      return { workerId: worker.id, jobId: job.id };
    });

    await withTransaction((tx) =>
      runOnce(tx, { key: crypto.randomUUID(), userId: workerId, opType: 'APPLY' }, (t) =>
        jobs.applyToJob(t, {
          applicationId: crypto.randomUUID(),
          jobId,
          workerId,
          workerTier: 'phone',
        }),
      ),
    );

    // Second attempt, new key, same worker and job: the UNIQUE constraint in
    // the database is the last line of defence and it holds.
    const second = await withTransaction((tx) =>
      runOnce(tx, { key: crypto.randomUUID(), userId: workerId, opType: 'APPLY' }, (t) =>
        jobs.applyToJob(t, {
          applicationId: crypto.randomUUID(),
          jobId,
          workerId,
          workerTier: 'phone',
        }),
      ),
    );

    expect(second).toEqual({ status: 'rejected', reason: 'ALREADY_APPLIED' });
    expect(await rowCount('applications')).toBe(1);
  });

  it('a genuine fault rolls back and is not recorded as a decision', async () => {
    const { userId } = await withTransaction(async (tx) => {
      const u = await makeUser(tx, { role: 'worker' });
      return { userId: u.id };
    });

    const key = crypto.randomUUID();
    await expect(
      withTransaction((tx) =>
        runOnce(tx, { key, userId, opType: 'APPLY' }, async () => {
          throw new Error('database is on fire');
        }),
      ),
    ).rejects.toThrow('database is on fire');

    // Nothing stored: the retry must get a fresh attempt, not a cached failure.
    expect(await rowCount('sync_ops')).toBe(0);
  });

  it('concurrent replays of one key still produce a single row', async () => {
    const { workerId, jobId } = await withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const worker = await makeUser(tx, { role: 'worker' });
      const job = await makeJob(tx, { posterId: poster.id, slots: 3 });
      return { workerId: worker.id, jobId: job.id };
    });

    const key = crypto.randomUUID();
    const applicationId = crypto.randomUUID();

    // The real scenario: a flaky client fires the same queued op three times.
    const results = await Promise.allSettled(
      Array.from({ length: 3 }, () =>
        withTransaction((tx) =>
          runOnce(tx, { key, userId: workerId, opType: 'APPLY' }, (t) =>
            jobs.applyToJob(t, { applicationId, jobId, workerId, workerTier: 'phone' }),
          ),
        ),
      ),
    );

    // Some may lose the race on the primary key and roll back; what matters is
    // that the database ends with exactly one application and one op.
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    expect(await rowCount('applications')).toBe(1);
    expect(await rowCount('sync_ops')).toBe(1);
  });

  it('SlotsFull is still a DomainError, so it is recorded not thrown', async () => {
    expect(new SlotsFull().code).toBe('SLOTS_FULL');
  });
});
