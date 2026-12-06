import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { getPool, closePool, withTransaction } from '../../../platform/db/pool.ts';
import { up } from '../../../platform/db/migrate.ts';
import { truncateAll, makeUser, makeJob } from '../../../test/db.ts';
import * as jobs from '../../jobs/index.ts';
import * as tasks from '../../tasks/index.ts';
import * as payments from '../index.ts';
import { NotAllowed, ReportOpen } from '../../../platform/errors.ts';

/**
 * MANDATORY TEST 5 (rules/testing.md): poster says paid + worker says not paid
 * → a `not_paid` report exists.
 *
 * The contradiction must raise the dispute by itself. A worker who was not
 * paid should not have to know that reporting is even an option.
 */
describe('payment records and mismatch', () => {
  beforeAll(async () => {
    await up();
  });
  beforeEach(truncateAll);
  afterAll(closePool);

  /** A job, an accepted worker and the resulting agreement. */
  async function acceptedAgreement() {
    return withTransaction(async (tx) => {
      const poster = await makeUser(tx, { role: 'poster' });
      const worker = await makeUser(tx, { role: 'worker' });
      const job = await makeJob(tx, { posterId: poster.id, slots: 1 });
      const app = await jobs.applyToJob(tx, {
        applicationId: crypto.randomUUID(),
        jobId: job.id,
        workerId: worker.id,
        workerTier: 'phone',
      });
      const agreement = await jobs.acceptApplicant(tx, {
        applicationId: app.id,
        posterId: poster.id,
      });
      return { posterId: poster.id, workerId: worker.id, agreementId: agreement.id };
    });
  }

  it('opens a not_paid report when the poster says paid and the worker says not received', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'marked_paid' }),
    );

    const state = await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'not_received' }),
    );

    expect(state.disputeReportId).toBeDefined();

    const { rows } = await getPool().query<{ type: string; status: string }>(
      'SELECT type, status FROM reports WHERE agreement_id = $1',
      [agreementId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'not_paid', status: 'open' });
  });

  it('agreement matches: paid then received opens no report', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'marked_paid' }),
    );
    const state = await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'confirmed_received' }),
    );

    expect(state.poster_marked_paid_at).not.toBeNull();
    expect(state.worker_confirmed_paid_at).not.toBeNull();
    expect(state.disputeReportId).toBeUndefined();
    expect(await withTransaction((tx) => tasks.hasOpenReport(tx, agreementId))).toBe(false);
  });

  it('does not duplicate the dispute when the worker repeats not_received', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'marked_paid' }),
    );
    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'not_received' }),
    );
    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'not_received' }),
    );

    const { rows } = await getPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM reports WHERE agreement_id = $1',
      [agreementId],
    );
    expect(rows[0]!.n).toBe(1);
  });

  it('keeps every declaration as evidence, even the contradictory ones', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'marked_paid' }),
    );
    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'not_received' }),
    );

    const events = await withTransaction((tx) => payments.listPaymentEvents(tx, agreementId));
    expect(events.map((e) => e.declaration)).toEqual(['marked_paid', 'not_received']);
  });

  it('only the poster can mark paid, and only the worker can confirm receipt', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    // A worker must not be able to settle the record by declaring themselves paid.
    await expect(
      withTransaction((tx) =>
        payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'marked_paid' }),
      ),
    ).rejects.toBeInstanceOf(NotAllowed);

    await expect(
      withTransaction((tx) =>
        payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'confirmed_received' }),
      ),
    ).rejects.toBeInstanceOf(NotAllowed);
  });

  it('a stranger cannot touch the payment record at all', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const stranger = await withTransaction((tx) => makeUser(tx, { role: 'worker' }));

    await expect(
      withTransaction((tx) =>
        payments.recordPayment(tx, {
          agreementId,
          workerId,
          posterId,
          actorId: stranger.id,
          declaration: 'not_received',
        }),
      ),
    ).rejects.toBeInstanceOf(NotAllowed);
  });

  it('an open report freezes completion until it is resolved', async () => {
    const { posterId, workerId, agreementId } = await acceptedAgreement();
    const ids = { agreementId, workerId, posterId };

    await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: posterId, declaration: 'marked_paid' }),
    );
    const state = await withTransaction((tx) =>
      payments.recordPayment(tx, { ...ids, actorId: workerId, declaration: 'not_received' }),
    );

    await expect(
      withTransaction((tx) => tasks.confirmDone(tx, { ...ids, actorId: posterId })),
    ).rejects.toBeInstanceOf(ReportOpen);

    // Once an admin resolves it, completion unblocks.
    const admin = await withTransaction((tx) => makeUser(tx, { role: 'admin' }));
    await withTransaction((tx) =>
      tasks.resolveReport(tx, {
        reportId: state.disputeReportId!,
        resolution: 'Spoke to both sides; payment confirmed by mobile money receipt.',
        adminId: admin.id,
      }),
    );

    const completion = await withTransaction((tx) =>
      tasks.confirmDone(tx, { ...ids, actorId: posterId }),
    );
    expect(completion.poster_confirmed_at).not.toBeNull();
  });
});
