import type { Tx } from '../../platform/db/pool.ts';
import type { Job, Application, Agreement } from './types.ts';

/**
 * The only file with SQL for the jobs module's tables (jobs, applications,
 * agreements). Nothing outside this module may read them; other modules call
 * the functions exported from `index.ts` (rules/backend-modules.md).
 */

export async function insertJob(
  tx: Tx,
  job: Omit<Job, 'created_at' | 'updated_at' | 'status'> & { status?: Job['status'] },
): Promise<Job> {
  const { rows } = await tx.query<Job>(
    `INSERT INTO jobs (id, poster_id, title, category, description, pay_amount_pesewas,
                       pay_unit, area, landmark, gps_address, starts_at, duration_minutes,
                       slots, requirements, requires_verified_worker, short_code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     RETURNING *`,
    [
      job.id, job.poster_id, job.title, job.category, job.description,
      job.pay_amount_pesewas, job.pay_unit, job.area, job.landmark, job.gps_address,
      job.starts_at, job.duration_minutes, job.slots, job.requirements,
      job.requires_verified_worker, job.short_code,
    ],
  );
  return rows[0]!;
}

export async function findJob(tx: Tx, jobId: string): Promise<Job | null> {
  const { rows } = await tx.query<Job>('SELECT * FROM jobs WHERE id = $1', [jobId]);
  return rows[0] ?? null;
}

/**
 * Lock the job row for update.
 *
 * This is the lock the whole slot guarantee rests on: two concurrent
 * acceptances serialise here, so the count that follows can be trusted
 * (ADR-001 §2.1).
 */
export async function lockJob(tx: Tx, jobId: string): Promise<Job | null> {
  const { rows } = await tx.query<Job>('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [jobId]);
  return rows[0] ?? null;
}

export async function countAccepted(tx: Tx, jobId: string): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM applications WHERE job_id = $1 AND status = 'accepted'`,
    [jobId],
  );
  return rows[0]?.n ?? 0;
}

export async function markJobFilled(tx: Tx, jobId: string): Promise<void> {
  await tx.query(`UPDATE jobs SET status = 'filled', updated_at = now() WHERE id = $1`, [jobId]);
}

export async function browseJobs(
  tx: Tx,
  f: { category?: string; area?: string; from?: Date; minPay?: number; limit: number; after?: string },
): Promise<Job[]> {
  const where: string[] = [`status = 'open'`];
  const vals: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    vals.push(v);
    where.push(sql.replace('?', `$${vals.length}`));
  };
  if (f.category) add('category = ?', f.category);
  if (f.area) add('area = ?', f.area);
  if (f.from) add('starts_at >= ?', f.from);
  if (f.minPay !== undefined) add('pay_amount_pesewas >= ?', f.minPay);
  // Keyset pagination on (starts_at, id): stable under inserts, unlike OFFSET.
  if (f.after) add('(starts_at, id) > (SELECT starts_at, id FROM jobs WHERE id = ?)', f.after);

  vals.push(f.limit);
  const { rows } = await tx.query<Job>(
    `SELECT * FROM jobs WHERE ${where.join(' AND ')}
     ORDER BY starts_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

export async function listJobsByPoster(tx: Tx, posterId: string, limit: number): Promise<Job[]> {
  const { rows } = await tx.query<Job>(
    'SELECT * FROM jobs WHERE poster_id = $1 ORDER BY created_at DESC LIMIT $2',
    [posterId, limit],
  );
  return rows;
}

export async function shortCodeExists(tx: Tx, code: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM jobs WHERE short_code = $1', [code]);
  return rows.length > 0;
}

// ───────────────────────────── applications ─────────────────────────────

export async function insertApplication(
  tx: Tx,
  a: { id: string; job_id: string; worker_id: string; channel: string; message?: string | null },
): Promise<Application> {
  const { rows } = await tx.query<Application>(
    `INSERT INTO applications (id, job_id, worker_id, channel, message)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [a.id, a.job_id, a.worker_id, a.channel, a.message ?? null],
  );
  return rows[0]!;
}

export async function findApplication(tx: Tx, id: string): Promise<Application | null> {
  const { rows } = await tx.query<Application>('SELECT * FROM applications WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function findApplicationByWorker(
  tx: Tx,
  jobId: string,
  workerId: string,
): Promise<Application | null> {
  const { rows } = await tx.query<Application>(
    'SELECT * FROM applications WHERE job_id = $1 AND worker_id = $2',
    [jobId, workerId],
  );
  return rows[0] ?? null;
}

export async function listApplicationsForJob(
  tx: Tx,
  jobId: string,
  status?: string,
): Promise<Application[]> {
  const { rows } = await tx.query<Application>(
    `SELECT * FROM applications WHERE job_id = $1 ${status ? 'AND status = $2' : ''}
     ORDER BY created_at`,
    status ? [jobId, status] : [jobId],
  );
  return rows;
}

export async function listApplicationsForWorker(
  tx: Tx,
  workerId: string,
  limit: number,
): Promise<Application[]> {
  const { rows } = await tx.query<Application>(
    'SELECT * FROM applications WHERE worker_id = $1 ORDER BY created_at DESC LIMIT $2',
    [workerId, limit],
  );
  return rows;
}

export async function setApplicationStatus(
  tx: Tx,
  id: string,
  status: Application['status'],
): Promise<Application> {
  const { rows } = await tx.query<Application>(
    'UPDATE applications SET status = $2, updated_at = now() WHERE id = $1 RETURNING *',
    [id, status],
  );
  return rows[0]!;
}

// ────────────────────────────── agreements ──────────────────────────────

export async function insertAgreement(
  tx: Tx,
  a: Omit<Agreement, 'accepted_at'>,
): Promise<Agreement> {
  const { rows } = await tx.query<Agreement>(
    `INSERT INTO agreements (id, job_id, application_id, worker_id, poster_id, job_title,
                             short_code, pay_amount_pesewas, pay_unit, starts_at,
                             duration_minutes, location_text)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [
      a.id, a.job_id, a.application_id, a.worker_id, a.poster_id, a.job_title,
      a.short_code, a.pay_amount_pesewas, a.pay_unit, a.starts_at,
      a.duration_minutes, a.location_text,
    ],
  );
  return rows[0]!;
}

export async function findAgreement(tx: Tx, id: string): Promise<Agreement | null> {
  const { rows } = await tx.query<Agreement>('SELECT * FROM agreements WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listAgreementsForUser(
  tx: Tx,
  userId: string,
  limit: number,
): Promise<Agreement[]> {
  const { rows } = await tx.query<Agreement>(
    `SELECT * FROM agreements WHERE worker_id = $1 OR poster_id = $1
     ORDER BY starts_at DESC LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

/** An agreement is created from exactly one application, so this is unique. */
export async function findAgreementByApplication(
  tx: Tx,
  applicationId: string,
): Promise<Agreement | null> {
  const { rows } = await tx.query<Agreement>(
    'SELECT * FROM agreements WHERE application_id = $1',
    [applicationId],
  );
  return rows[0] ?? null;
}
