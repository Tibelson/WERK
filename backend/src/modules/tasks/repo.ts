import type { Tx } from '../../platform/db/pool.ts';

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
  return rows[0]!;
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
  opts: { status?: 'open' | 'resolved'; type?: Report['type']; limit: number },
): Promise<Report[]> {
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
  vals.push(opts.limit);
  const { rows } = await tx.query<Report>(
    `SELECT * FROM reports ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY created_at DESC LIMIT $${vals.length}`,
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
  return rows[0]!;
}
