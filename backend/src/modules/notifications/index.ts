import type { Tx } from '../../platform/db/pool.ts';
import { logger, maskPhone } from '../../platform/log.ts';
import type { Providers } from '../../platform/providers/index.ts';
import * as identity from '../identity/index.ts';

/**
 * Public API of the NOTIFICATIONS module (ratings, notification_log).
 *
 * The governing rule: **a notification failure must never block or roll back
 * the business write** (ADR-001 §2.3). A poster creating a job succeeds even
 * when the SMS aggregator is down.
 *
 * So `notify` is called *after* the business transaction commits, never inside
 * it, and it swallows provider failures into the log rather than rethrowing.
 */

export type NotifyEvent =
  | { kind: 'application_accepted'; to: { userId: string; phone: string }; jobTitle: string; shortCode: string; startsAt: Date; area: string; payPesewas: number; payUnit: string }
  | { kind: 'application_rejected'; to: { userId: string; phone: string }; jobTitle: string }
  | { kind: 'payment_marked'; to: { userId: string; phone: string }; jobTitle: string }
  | { kind: 'report_resolved'; to: { userId: string; phone: string }; resolution: string };

function formatGhs(pesewas: number): string {
  return `GHS ${Math.floor(pesewas / 100)}.${String(pesewas % 100).padStart(2, '0')}`;
}

/**
 * SMS bodies.
 *
 * Written for someone with no app open, on a feature phone, who pays per
 * message. One segment where possible, and the job short code included so they
 * can act over USSD (notification-event skill).
 */
function render(event: NotifyEvent): { template: string; body: string } {
  switch (event.kind) {
    case 'application_accepted': {
      const when = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Africa/Accra',
      }).format(event.startsAt);
      return {
        template: 'application_accepted',
        body: `WERK: You got the job. ${event.jobTitle}, ${when}, ${event.area}. ${formatGhs(event.payPesewas)}/${event.payUnit}. Code ${event.shortCode}.`,
      };
    }
    case 'application_rejected':
      return {
        template: 'application_rejected',
        body: `WERK: ${event.jobTitle} has been filled. Other jobs are waiting — dial the WERK code to see them.`,
      };
    case 'payment_marked':
      return {
        template: 'payment_marked',
        body: `WERK: The poster marked your pay for ${event.jobTitle} as sent. Confirm when you receive it.`,
      };
    case 'report_resolved':
      return {
        template: 'report_resolved',
        body: `WERK: Your reported problem has been reviewed. ${event.resolution.slice(0, 90)}`,
      };
  }
}

/**
 * Send a notification and record the outcome.
 *
 * `eventKey` makes this idempotent: a retried background job hits the unique
 * constraint on (event_key, recipient, template) and does not send twice.
 *
 * Never throws. A provider outage is logged as a failed row; the caller has
 * already committed and must not be rolled back because an SMS did not go.
 */
export async function notify(
  tx: Tx,
  providers: Pick<Providers, 'sms'>,
  args: { eventKey: string; event: NotifyEvent },
): Promise<{ status: 'sent' | 'failed' | 'duplicate' }> {
  const { template, body } = render(args.event);
  const recipient = args.event.to;

  // Claim the send first. If the row already exists this op has run before.
  const claim = await tx.query(
    `INSERT INTO notification_log (recipient_id, channel, template, event_key, status)
     VALUES ($1, 'sms', $2, $3, 'queued')
     ON CONFLICT (event_key, recipient_id, template) DO NOTHING
     RETURNING id`,
    [recipient.userId, template, args.eventKey],
  );
  if (claim.rows.length === 0) return { status: 'duplicate' };
  const logId = (claim.rows[0] as { id: string }).id;

  try {
    await providers.sms.send({ to: recipient.phone, body });
    await tx.query(
      `UPDATE notification_log SET status = 'sent', attempts = attempts + 1, updated_at = now() WHERE id = $1`,
      [logId],
    );
    return { status: 'sent' };
  } catch (err) {
    // Contained here on purpose. The business row is already committed.
    const reason = err instanceof Error ? err.message : 'unknown';
    await tx.query(
      `UPDATE notification_log SET status = 'failed', failure_reason = $2,
              attempts = attempts + 1, updated_at = now() WHERE id = $1`,
      [logId, reason],
    );
    logger.warn(
      { event: 'notification.failed', template, to: maskPhone(recipient.phone), reason },
      'notification failed; business write unaffected',
    );
    return { status: 'failed' };
  }
}

// ───────────────────────────────── ratings ─────────────────────────────────

export type Rating = {
  id: string;
  agreement_id: string;
  rater_id: string;
  ratee_id: string;
  stars: number;
  comment: string | null;
};

/** Record a rating and refresh the ratee's average. */
export async function rate(
  tx: Tx,
  args: {
    agreementId: string;
    raterId: string;
    rateeId: string;
    stars: number;
    comment?: string | null;
  },
): Promise<Rating> {
  const { rows } = await tx.query<Rating>(
    `INSERT INTO ratings (agreement_id, rater_id, ratee_id, stars, comment)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (agreement_id, rater_id) DO UPDATE SET stars = EXCLUDED.stars,
       comment = EXCLUDED.comment
     RETURNING *`,
    [args.agreementId, args.raterId, args.rateeId, args.stars, args.comment ?? null],
  );

  // `ratings` is ours; `worker_profiles` is identity's. Compute the average
  // here, then ask identity to store it — writing that table directly would be
  // the boundary erosion ADR-001 §9 warns about, and the folders would still
  // look separate while the modules had quietly coupled.
  const { rows: avgRows } = await tx.query<{ avg: number | null }>(
    'SELECT round(avg(stars)::numeric, 1) AS avg FROM ratings WHERE ratee_id = $1',
    [args.rateeId],
  );
  await identity.setWorkerRating(tx, args.rateeId, avgRows[0]?.avg ?? null);

  return rows[0]!;
}

export async function listNotifications(
  tx: Tx,
  recipientId: string,
  limit = 50,
): Promise<{ template: string; status: string; created_at: Date }[]> {
  const { rows } = await tx.query<{ template: string; status: string; created_at: Date }>(
    `SELECT template, status, created_at FROM notification_log
     WHERE recipient_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [recipientId, limit],
  );
  return rows;
}
