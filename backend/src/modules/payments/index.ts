import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { NotAllowed } from '../../platform/errors.ts';
import * as tasks from '../tasks/index.ts';

/**
 * Public API of the PAYMENTS module.
 *
 * WERK **does not move money** (research.md §8, AGENTS.md rule 6). This module
 * records claims only: the poster says they paid, the worker says whether they
 * received it. Every declaration is appended to `payment_events`, so a dispute
 * can be reconstructed from the record rather than from the latest state.
 *
 * It owns `payment_events` and the payment columns on `completions`. It reaches
 * the latter through the tasks module's exported functions, never by querying
 * that module's table directly.
 */

export type Declaration = 'marked_paid' | 'confirmed_received' | 'not_received';

const input = z.object({
  agreementId: z.uuid(),
  actorId: z.uuid(),
  declaration: z.enum(['marked_paid', 'confirmed_received', 'not_received']),
  workerId: z.uuid(),
  posterId: z.uuid(),
});

export type RecordPaymentInput = z.input<typeof input>;

export type PaymentState = {
  poster_marked_paid_at: Date | null;
  worker_confirmed_paid_at: Date | null;
  /** Set when the two sides disagree and a report was opened. */
  disputeReportId?: string;
};

/**
 * Record a payment declaration.
 *
 * The rule that gives this module its reason to exist: **poster says paid +
 * worker says not received → a `not_paid` report opens automatically**
 * (architecture.md §10). Nobody has to know to complain; the contradiction
 * itself raises the dispute.
 */
export async function recordPayment(tx: Tx, raw: RecordPaymentInput): Promise<PaymentState> {
  const i = input.parse(raw);

  const isPoster = i.actorId === i.posterId;
  const isWorker = i.actorId === i.workerId;
  if (!isPoster && !isWorker) throw new NotAllowed('You are not part of this agreement.');

  // Only the payer can claim to have paid, and only the payee can confirm
  // receipt. Otherwise one side could settle the record alone.
  if (i.declaration === 'marked_paid' && !isPoster) {
    throw new NotAllowed('Only the poster can mark the pay as sent.');
  }
  if (i.declaration !== 'marked_paid' && !isWorker) {
    throw new NotAllowed('Only the worker can confirm the payment.');
  }

  await tasks.ensureCompletion(tx, i.agreementId);

  // Append-only: the event log is the evidence, the columns are the summary.
  await tx.query(
    `INSERT INTO payment_events (agreement_id, actor_id, declaration) VALUES ($1,$2,$3)`,
    [i.agreementId, i.actorId, i.declaration],
  );

  if (i.declaration === 'marked_paid') {
    await tasks.setPaymentTimestamp(tx, i.agreementId, 'poster_marked_paid_at');
  } else if (i.declaration === 'confirmed_received') {
    await tasks.setPaymentTimestamp(tx, i.agreementId, 'worker_confirmed_paid_at');
  }

  const completion = await tasks.getCompletion(tx, i.agreementId);

  let disputeReportId: string | undefined;
  if (i.declaration === 'not_received' && completion?.poster_marked_paid_at) {
    // The contradiction: the poster says it was sent, the worker says it never
    // arrived. That is a dispute, and it opens itself.
    const report = await tasks.openSystemReport(tx, {
      agreementId: i.agreementId,
      reporterId: i.actorId,
      type: 'not_paid',
      details: 'Poster marked the pay as sent; worker reported it was not received.',
    });
    disputeReportId = report.id;
  }

  return {
    poster_marked_paid_at: completion?.poster_marked_paid_at ?? null,
    worker_confirmed_paid_at: completion?.worker_confirmed_paid_at ?? null,
    ...(disputeReportId ? { disputeReportId } : {}),
  };
}

/** The full declaration history for one agreement, oldest first. */
export async function listPaymentEvents(
  tx: Tx,
  agreementId: string,
): Promise<{ actor_id: string; declaration: Declaration; created_at: Date }[]> {
  const { rows } = await tx.query<{
    actor_id: string;
    declaration: Declaration;
    created_at: Date;
  }>(
    'SELECT actor_id, declaration, created_at FROM payment_events WHERE agreement_id = $1 ORDER BY created_at',
    [agreementId],
  );
  return rows;
}
