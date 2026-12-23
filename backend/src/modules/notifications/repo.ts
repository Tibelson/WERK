import type { Tx } from '../../platform/db/pool.ts';

export type ScheduledNotification = {
  id: string;
  agreement_id: string;
  recipient_id: string;
  kind: 'job_reminder' | 'completion_prompt';
  due_at: Date;
  expires_at: Date;
  attempts: number;
  lease_token: string;
};

export async function enqueueScheduled(
  tx: Tx,
  row: Pick<
    ScheduledNotification,
    'agreement_id' | 'recipient_id' | 'kind' | 'due_at' | 'expires_at'
  >,
): Promise<void> {
  await tx.query(
    `INSERT INTO scheduled_notifications
       (agreement_id, recipient_id, kind, due_at, expires_at, next_attempt_at)
     VALUES ($1,$2,$3,$4,$5,$4)
     ON CONFLICT (agreement_id, recipient_id, kind) DO NOTHING`,
    [row.agreement_id, row.recipient_id, row.kind, row.due_at, row.expires_at],
  );
}

/** One short transaction claims a row. The network call happens AFTER commit. */
export async function claimScheduled(tx: Tx, now: Date): Promise<ScheduledNotification | null> {
  // Expired leases can be reclaimed; exhausted retries and obsolete reminders stop.
  await tx.query(
    `WITH expired AS (UPDATE scheduled_notifications SET status = 'failed', failure_reason = 'expired_or_exhausted',
       lease_token = NULL, lease_until = NULL, updated_at = $1
     WHERE status IN ('pending','sending') AND (lease_until IS NULL OR lease_until <= $1)
       AND (expires_at <= $1 OR attempts >= 5) RETURNING id)
     UPDATE notification_log SET status = 'failed', failure_reason = 'expired_or_exhausted', updated_at = $1
       WHERE event_key IN (SELECT 'scheduled:' || id::text FROM expired)`,
    [now],
  );
  const { rows } = await tx.query<ScheduledNotification>(
    `WITH candidate AS (
       SELECT id FROM scheduled_notifications
       WHERE status IN ('pending','sending') AND next_attempt_at <= $1
         AND due_at <= $1 AND expires_at > $1 AND attempts < 5
         AND (lease_until IS NULL OR lease_until <= $1)
       ORDER BY next_attempt_at, id FOR UPDATE SKIP LOCKED LIMIT 1
     ) UPDATE scheduled_notifications n
       SET status = 'sending', attempts = attempts + 1, lease_token = gen_random_uuid(),
           lease_until = $1::timestamptz + interval '1 minute', updated_at = $1
       FROM candidate WHERE n.id = candidate.id RETURNING n.*`,
    [now],
  );
  const row = rows[0];
  if (!row) return null;
  await tx.query(
    `INSERT INTO notification_log (recipient_id, channel, template, event_key, status, attempts)
       VALUES ($1,'sms',$2,$3,'queued',$4)
     ON CONFLICT (event_key, recipient_id, template) DO UPDATE
       SET status = 'queued', attempts = EXCLUDED.attempts, failure_reason = NULL, updated_at = $5`,
    [row.recipient_id, row.kind, `scheduled:${row.id}`, row.attempts, now],
  );
  return row;
}

export async function finishScheduled(
  tx: Tx,
  row: ScheduledNotification,
  outcome: 'sent' | 'skipped' | 'failed',
  now: Date,
): Promise<void> {
  const retry = outcome === 'failed' && row.attempts < 5;
  const delayMinutes = Math.min(60, 2 ** (row.attempts - 1));
  const reason =
    outcome === 'sent' ? null : outcome === 'skipped' ? 'no_longer_needed' : 'provider_failure';
  const result = await tx.query(
    `UPDATE scheduled_notifications SET status = $3, failure_reason = $4,
       next_attempt_at = $5::timestamptz + $6 * interval '1 minute',
       lease_token = NULL, lease_until = NULL, updated_at = $5
     WHERE id = $1 AND lease_token = $2 RETURNING id`,
    [row.id, row.lease_token, retry ? 'pending' : outcome, reason, now, delayMinutes],
  );
  if (!result.rowCount) return; // A stale worker must not overwrite a newer lease.
  await tx.query(
    `UPDATE notification_log SET status = $3, failure_reason = $4, updated_at = $5
     WHERE event_key = $1 AND recipient_id = $2 AND template = $6`,
    [
      `scheduled:${row.id}`,
      row.recipient_id,
      outcome === 'sent' ? 'sent' : 'failed',
      reason,
      now,
      row.kind,
    ],
  );
}
