import type { Tx } from './db/pool.ts';
import { isDomainError } from './errors.ts';

/**
 * Idempotency.
 *
 * Every write reachable from offline sync or a retry runs through `runOnce`.
 * The key, the work and the result are committed in **one transaction**, so a
 * crash between doing the work and recording the key is impossible — that race
 * is exactly how a retry creates a second row.
 *
 * A rejected op is recorded too: replaying it returns the same rejection rather
 * than re-running the work and possibly rejecting for a different reason.
 *
 * A key belongs to the user who first used it, for one kind of operation. Keys
 * double as row ids that the other party can see (an application id is visible
 * to the poster), so a key presented by anyone else, or for a different
 * operation, is refused rather than answered with someone else's stored result.
 */

export type OpOutcome<T> = { status: 'ok'; result: T } | { status: 'rejected'; reason: string };

type StoredRow = {
  status: 'ok' | 'rejected';
  reason: string | null;
  result: unknown;
  user_id: string;
  op_type: string;
};

/** Look up a previously stored result for this key, with its owner. */
export async function findStored(
  tx: Tx,
  key: string,
): Promise<
  { status: 'ok' | 'rejected'; reason?: string; result?: unknown; userId: string; opType: string } | null
> {
  const { rows } = await tx.query<StoredRow>(
    'SELECT status, reason, result, user_id, op_type FROM sync_ops WHERE idempotency_key = $1',
    [key],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    status: row.status,
    userId: row.user_id,
    opType: row.op_type,
    ...(row.reason ? { reason: row.reason } : {}),
    ...(row.result !== null ? { result: row.result } : {}),
  };
}

/**
 * Run `work` at most once for `key`.
 *
 * Replaying a key returns the stored outcome without re-running the work.
 * A domain error is recorded as a rejection, so the client gets a stable answer
 * instead of a different error on each retry; anything the work wrote before
 * the error is undone first (savepoint), so a rejection never leaves a partial
 * write behind.
 */
export async function runOnce<T>(
  tx: Tx,
  opts: { key: string; userId: string; opType: string },
  work: (tx: Tx) => Promise<T>,
): Promise<OpOutcome<T>> {
  const stored = await findStored(tx, opts.key);
  if (stored) {
    // Someone else's key, or this user's key for another operation: never
    // return the stored result. Not recorded — the key is already taken.
    if (stored.userId !== opts.userId || stored.opType !== opts.opType) {
      return { status: 'rejected', reason: 'IDEMPOTENCY_KEY_REUSED' };
    }
    return stored.status === 'ok'
      ? { status: 'ok', result: stored.result as T }
      : { status: 'rejected', reason: stored.reason ?? 'REJECTED' };
  }

  let outcome: OpOutcome<T>;
  await tx.query('SAVEPOINT run_once');
  try {
    const result = await work(tx);
    await tx.query('RELEASE SAVEPOINT run_once');
    // Normalise through JSON on the first call too.
    //
    // A replay reads the result back out of jsonb, where Dates have become ISO
    // strings. Without this, the first caller gets Date objects and the replay
    // gets strings for the same op — "the stored result unchanged"
    // (rules/sync-offline.md) has to mean the same shape both times, or
    // clients branch on which attempt they happened to be.
    outcome = { status: 'ok', result: JSON.parse(JSON.stringify(result ?? null)) as T };
  } catch (err) {
    // A domain error is a decision the system made — record it so the answer
    // is stable. Anything else is a genuine fault: let it roll the transaction
    // back, and let the retry try again from scratch.
    if (!isDomainError(err)) throw err;
    await tx.query('ROLLBACK TO SAVEPOINT run_once');
    outcome = { status: 'rejected', reason: err.code };
  }

  await tx.query(
    `INSERT INTO sync_ops (idempotency_key, user_id, op_type, status, reason, result)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      opts.key,
      opts.userId,
      opts.opType,
      outcome.status,
      outcome.status === 'rejected' ? outcome.reason : null,
      outcome.status === 'ok' ? JSON.stringify(outcome.result ?? null) : null,
    ],
  );

  return outcome;
}
