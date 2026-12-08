import type { Tx } from '../../platform/db/pool.ts';
import { afterPage, pageT, type PagePosition, type Paged } from '../../platform/db/keyset.ts';

/** The only file with SQL for the tasks module's tables (completions, reports). */

export type Completion = {
  agreement_id: string;
  worker_confirmed_at: Date | null;
  poster_confirmed_at: Date | null;
  poster_marked_paid_at: Date | null;
  worker_confirmed_paid_at: Date | null;
};

export type Report = {
  id: string;
  agreement_id: string;
  reporter_id: string;
  type: 'no_show' | 'not_paid' | 'unsafe' | 'other';
  details: string | null;
  status: 'open' | 'resolved';
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: Date | null;
  created_at: Date;
};

/** Create the row if absent, then return it. Safe to call repeatedly. */
export async function ensureCompletion(tx: Tx, agreementId: string): Promise<Completion> {
  const { rows } = await tx.query<Completion>(
    `INSERT INTO completions (agreement_id) VALUES ($1)
     ON CONFLICT (agreement_id) DO UPDATE SET agreement_id = EXCLUDED.agreement_id
     RETURNING *`,
    [agreementId],
  );
  return rows[0]!;
}

export async function findCompletion(tx: Tx, agreementId: string): Promise<Completion | null> {
  const { rows } = await tx.query<Completion>(
    'SELECT * FROM completions WHERE agreement_id = $1',
    [agreementId],
  );
  return rows[0] ?? null;
}

/** Batch classification for agreement lists; jobs supplies the authorised ids. */
export async function completedAgreementIds(tx: Tx, agreementIds: string[]): Promise<Set<string>> {
  if (agreementIds.length === 0) return new Set();
  const { rows } = await tx.query<{ agreement_id: string }>(
    `SELECT agreement_id FROM completions
     WHERE agreement_id = ANY($1::uuid[])
       AND worker_confirmed_at IS NOT NULL AND poster_confirmed_at IS NOT NULL`,
    [agreementIds],
  );
  return new Set(rows.map((row) => row.agreement_id));
}

/**
 * Set one side's confirmation timestamp, only if it is not already set.
 * `COALESCE` makes a repeated confirmation a no-op rather than moving the time.
 */
export async function setConfirmed(
  tx: Tx,
  agreementId: string,
  side: 'worker' | 'poster',
): Promise<Completion> {
  const column = side === 'worker' ? 'worker_confirmed_at' : 'poster_confirmed_at';
  const { rows } = await tx.query<Completion>(
    `UPDATE completions SET ${column} = COALESCE(${column}, now()), updated_at = now()
     WHERE agreement_id = $1 RETURNING *`,
    [agreementId],
  );
  return rows[0]!;
}

export async function setPaymentTimestamp(
  tx: Tx,
  agreementId: string,
  column: 'poster_marked_paid_at' | 'worker_confirmed_paid_at',
): Promise<Completion> {
  const { rows } = await tx.query<Completion>(
    `UPDATE completions SET ${column} = COALESCE(${column}, now()), updated_at = now()
     WHERE agreement_id = $1 RETURNING *`,
    [agreementId],
  );
  return rows[0]!;
}

export async function insertReport(
  tx: Tx,
  r: {
    id: string;
    agreement_id: string;
    reporter_id: string;
    type: Report['type'];
    details?: string | null;
  },
): Promise<Report> {
  const { rows } = await tx.query<Report>(
    `INSERT INTO reports (id, agreement_id, reporter_id, type, details)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
     RETURNING *`,
    [r.id, r.agreement_id, r.reporter_id, r.type, r.details ?? null],
  );
  await touchCompletion(tx, r.agreement_id);
  return rows[0]!;
}

/**
 * Bump the completion's `updated_at`.
 *
 * `has_open_report` is derived from `reports`, but devices learn about changes
 * through the completions feed — so opening or resolving a report has to move
 * the completion row too, or the "on hold" state never reaches a phone.
 */
async function touchCompletion(tx: Tx, agreementId: string): Promise<void> {
  await tx.query('UPDATE completions SET updated_at = now() WHERE agreement_id = $1', [agreementId]);
}

export async function findReport(tx: Tx, id: string): Promise<Report | null> {
  const { rows } = await tx.query<Report>('SELECT * FROM reports WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function hasOpenReport(tx: Tx, agreementId: string): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM reports WHERE agreement_id = $1 AND status = 'open' LIMIT 1`,
    [agreementId],
  );
  return rows.length > 0;
}

export async function findOpenReportOfType(
  tx: Tx,
  agreementId: string,
  type: Report['type'],
): Promise<Report | null> {
  const { rows } = await tx.query<Report>(
    `SELECT * FROM reports WHERE agreement_id = $1 AND type = $2 AND status = 'open' LIMIT 1`,
    [agreementId, type],
  );
  return rows[0] ?? null;
}

export async function listReports(
  tx: Tx,
  opts: { status?: 'open' | 'resolved'; type?: Report['type']; limit: number; after?: PagePosition | null },
): Promise<Paged<Report>[]> {
  const where: string[] = [];
  const vals: unknown[] = [];
  if (opts.status) {
    vals.push(opts.status);
    where.push(`status = $${vals.length}`);
  }
  if (opts.type) {
    vals.push(opts.type);
    where.push(`type = $${vals.length}`);
  }
  where.push(afterPage('created_at', 'desc', opts.after, vals));
  vals.push(opts.limit);
  const { rows } = await tx.query<Paged<Report>>(
    `SELECT *, ${pageT('created_at')} FROM reports WHERE ${where.join(' AND ')}
     ORDER BY created_at DESC, id DESC LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

export async function resolveReportRow(
  tx: Tx,
  id: string,
  resolution: string,
  resolvedBy: string,
): Promise<Report> {
  const { rows } = await tx.query<Report>(
    `UPDATE reports SET status = 'resolved', resolution = $2, resolved_by = $3,
            resolved_at = now(), updated_at = now()
     WHERE id = $1 RETURNING *`,
    [id, resolution, resolvedBy],
  );
  await touchCompletion(tx, rows[0]!.agreement_id);
  return rows[0]!;
}

/** Keyset position in the completions change feed; `id` is the agreement id. */
export type CompletionFeedPosition = { t: string; id: string };

/**
 * Completions for the given agreements, changed after `pos`.
 *
 * The caller passes the agreement ids (from the jobs module), because this
 * module may not read the agreements table to work out who is a party.
 */
export async function listCompletionsChanged(
  tx: Tx,
  agreementIds: string[],
  pos: CompletionFeedPosition | null,
  limit: number,
): Promise<(Completion & { feed_t: string })[]> {
  if (agreementIds.length === 0) return [];
  const vals: unknown[] = [agreementIds];
  let where = 'TRUE';
  if (pos) {
    vals.push(pos.t, pos.id);
    where = '(updated_at, agreement_id) > ($2::timestamptz, $3::uuid)';
  }
  vals.push(limit);
  const { rows } = await tx.query<Completion & { feed_t: string }>(
    `SELECT *, to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS feed_t
     FROM completions
     WHERE agreement_id = ANY($1::uuid[]) AND ${where}
     ORDER BY updated_at, agreement_id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}
