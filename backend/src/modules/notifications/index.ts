import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { logger, maskPhone } from '../../platform/log.ts';
import type { Providers, PushTarget } from '../../platform/providers/index.ts';
import { config } from '../../platform/config.ts';
import * as identity from '../identity/index.ts';
export { runScheduledNotifications } from './scheduled.ts';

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
  | { kind: 'report_resolved'; to: { userId: string; phone: string }; resolution: string }
  | { kind: 'worker_registered'; to: { userId: string; phone: string }; agentName: string }
  | { kind: 'job_details'; to: { userId: string | null; phone: string }; text: string }
  | { kind: 'otp'; to: { userId: string | null; phone: string }; code: string; ttlMinutes: number };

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
    case 'otp':
      // The only template that carries a secret. notification_log stores the
      // template name, never the body, so the code is not persisted either.
      return {
        template: 'otp',
        body: `WERK: Your sign-in code is ${event.code}. It expires in ${event.ttlMinutes} minutes. Never share it, not even with WERK staff.`,
      };
    case 'job_details':
      return { template: 'job_details', body: `WERK: ${event.text}`.slice(0, 160) };
    case 'worker_registered':
      // The consent check: the account does nothing until the owner of this
      // phone confirms (architecture.md §8.2).
      return {
        template: 'worker_registered',
        body: `WERK: ${event.agentName.slice(0, 30)} registered you for WERK jobs. To confirm, dial ${config().USSD_CODE} and choose 5. Not you? Ignore this.`,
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
  providers: Pick<Providers, 'sms'> & Partial<Pick<Providers, 'push'>>,
  args: { eventKey: string; event: NotifyEvent },
): Promise<{ status: 'sent' | 'failed' | 'duplicate' }> {
  const { template, body } = render(args.event);
  const recipient = args.event.to;

  // Push goes to app users with a registered device; SMS always goes, because
  // it is the channel that reaches every phone (USSD users have no app).
  if (providers.push && recipient.userId) await pushToDevices(tx, providers.push, args.eventKey, template, recipient.userId, body);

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

async function pushToDevices(
  tx: Tx,
  push: Providers['push'],
  eventKey: string,
  template: string,
  userId: string,
  body: string,
): Promise<void> {
  const targets = await listDevices(tx, userId);
  if (targets.length === 0) return;
  const pushTemplate = `${template}.push`;
  const claim = await tx.query(
    `INSERT INTO notification_log (recipient_id, channel, template, event_key, status)
     VALUES ($1, 'push', $2, $3, 'queued')
     ON CONFLICT (event_key, recipient_id, template) DO NOTHING
     RETURNING id`,
    [userId, pushTemplate, eventKey],
  );
  if (claim.rows.length === 0) return;
  const logId = (claim.rows[0] as { id: string }).id;
  try {
    await push.send({ userId, targets, title: 'WERK', body: body.replace(/^WERK: /, '') });
    await tx.query(
      `UPDATE notification_log SET status = 'sent', attempts = attempts + 1, updated_at = now() WHERE id = $1`,
      [logId],
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown';
    await tx.query(
      `UPDATE notification_log SET status = 'failed', failure_reason = $2,
              attempts = attempts + 1, updated_at = now() WHERE id = $1`,
      [logId, reason],
    );
    logger.warn({ event: 'push.failed', template, userId, reason }, 'push failed; business write unaffected');
  }
}

// ─────────────────────────────── device tokens ───────────────────────────────

const deviceInput = z.object({
  platform: z.enum(['android', 'ios']),
  token: z.string().min(1).max(4096),
});

/**
 * Register a push token. Upserts by token: a token belongs to one user at a
 * time, so a shared phone that changes hands moves to the new user.
 */
export async function registerDevice(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const i = deviceInput.parse(raw);
  await tx.query(
    `INSERT INTO device_tokens (token, user_id, platform) VALUES ($1,$2,$3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id,
       platform = EXCLUDED.platform, updated_at = now()`,
    [i.token, userId, i.platform],
  );
}

/** Remove a token, only if it is the caller's. */
export async function unregisterDevice(tx: Tx, userId: string, raw: unknown): Promise<void> {
  const token = z.object({ token: z.string().min(1).max(4096) }).parse(raw).token;
  await tx.query('DELETE FROM device_tokens WHERE token = $1 AND user_id = $2', [token, userId]);
}

export async function listDevices(tx: Tx, userId: string): Promise<PushTarget[]> {
  const { rows } = await tx.query<PushTarget>(
    'SELECT platform, token FROM device_tokens WHERE user_id = $1',
    [userId],
  );
  return rows;
}

/** Has this person already rated this agreement? Drives `can_rate`. */
export async function hasRated(tx: Tx, agreementId: string, raterId: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM ratings WHERE agreement_id = $1 AND rater_id = $2', [
    agreementId,
    raterId,
  ]);
  return rows.length > 0;
}

/** Forget every push token of a deleted account. */
export async function forgetUserDevices(tx: Tx, userId: string): Promise<void> {
  await tx.query('DELETE FROM device_tokens WHERE user_id = $1', [userId]);
}
