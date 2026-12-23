import type { Tx } from '../../platform/db/pool.ts';
import type { Job, Application, Agreement } from './types.ts';
import { afterPage, pageT, type PagePosition, type Paged } from '../../platform/db/keyset.ts';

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

/** Due notification candidates. Only jobs-owned tables are read here. */
export async function listReminderCandidates(
  tx: Tx,
  now: Date,
  after: PagePosition | null,
  limit: number,
): Promise<Paged<Agreement>[]> {
  const vals: unknown[] = [now];
  const position = afterPage('starts_at', 'asc', after, vals, 'a');
  vals.push(limit);
  const { rows } = await tx.query<Paged<Agreement>>(
    `SELECT a.*, ${pageT('starts_at', 'a')} FROM agreements a
     JOIN jobs j ON j.id = a.job_id
     WHERE j.status <> 'cancelled' AND ${position} AND (
       (a.starts_at > $1 AND a.starts_at <= $1::timestamptz + interval '2 hours')
       OR (a.duration_minutes IS NOT NULL
         AND a.starts_at + a.duration_minutes * interval '1 minute' + interval '48 hours' <= $1
         AND a.starts_at + a.duration_minutes * interval '1 minute' + interval '7 days' > $1)
     ) ORDER BY a.starts_at, a.id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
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
  f: { category?: string; area?: string; from?: Date; minPay?: number; limit: number; after?: PagePosition | null },
): Promise<Paged<Job>[]> {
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
  where.push(afterPage('starts_at', 'asc', f.after, vals));

  vals.push(f.limit);
  const { rows } = await tx.query<Paged<Job>>(
    `SELECT *, ${pageT('starts_at')} FROM jobs WHERE ${where.join(' AND ')}
     ORDER BY starts_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

export async function listJobsByPoster(
  tx: Tx,
  posterId: string,
  limit: number,
  after: PagePosition | null = null,
): Promise<Paged<Job>[]> {
  const vals: unknown[] = [posterId];
  const where = afterPage('created_at', 'desc', after, vals);
  vals.push(limit);
  const { rows } = await tx.query<Paged<Job>>(
    `SELECT *, ${pageT('created_at')} FROM jobs WHERE poster_id = $1 AND ${where}
     ORDER BY created_at DESC, id DESC LIMIT $${vals.length}`,
    vals,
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
  page: { limit: number; after: PagePosition | null } = { limit: 1000, after: null },
): Promise<Paged<Application>[]> {
  const vals: unknown[] = [jobId];
  let statusSql = '';
  if (status) {
    vals.push(status);
    statusSql = `AND status = $${vals.length}`;
  }
  const where = afterPage('created_at', 'asc', page.after, vals);
  vals.push(page.limit);
  const { rows } = await tx.query<Paged<Application>>(
    `SELECT *, ${pageT('created_at')} FROM applications WHERE job_id = $1 ${statusSql} AND ${where}
     ORDER BY created_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

export async function listApplicationsForWorker(
  tx: Tx,
  workerId: string,
  limit: number,
  after: PagePosition | null = null,
  status?: string,
): Promise<Paged<Application>[]> {
  const vals: unknown[] = [workerId];
  let statusSql = '';
  if (status) {
    vals.push(status);
    statusSql = `AND status = $${vals.length}`;
  }
  const where = afterPage('created_at', 'desc', after, vals);
  vals.push(limit);
  const { rows } = await tx.query<Paged<Application>>(
    `SELECT *, ${pageT('created_at')} FROM applications WHERE worker_id = $1 ${statusSql} AND ${where}
     ORDER BY created_at DESC, id DESC LIMIT $${vals.length}`,
    vals,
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
  after: PagePosition | null = null,
): Promise<Paged<Agreement>[]> {
  const vals: unknown[] = [userId];
  const where = afterPage('starts_at', 'desc', after, vals);
  vals.push(limit);
  const { rows } = await tx.query<Paged<Agreement>>(
    `SELECT *, ${pageT('starts_at')} FROM agreements
     WHERE (worker_id = $1 OR poster_id = $1) AND ${where}
     ORDER BY starts_at DESC, id DESC LIMIT $${vals.length}`,
    vals,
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

// ───────────────────────── change feed (sync pull) ─────────────────────────

/**
 * A keyset position in a change feed: the row's `updated_at` as Postgres text
 * (microsecond precision — a JS Date truncates to milliseconds and would skip
 * or repeat rows sharing a millisecond) plus the id as a tie-breaker.
 */
export type FeedPosition = { t: string; id: string };

/** Each row carries its own feed position so the caller can build the next cursor. */
export type WithPosition<T> = T & { feed_t: string };

const FEED_T = `to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS feed_t`;

/** `(updated_at, id) > position`, appending the values to `vals`. */
function afterPosition(pos: FeedPosition | null, vals: unknown[]): string {
  if (!pos) return 'TRUE';
  vals.push(pos.t, pos.id);
  return `(updated_at, id) > ($${vals.length - 1}::timestamptz, $${vals.length}::uuid)`;
}

/**
 * Jobs a user's device should hold, changed after `pos`.
 *
 * First pull (no position): open jobs plus the user's own and applied-to jobs.
 * Later pulls: every changed job, so a job filled or cancelled while the device
 * was offline reaches it and drops out of the local "open" list.
 */
export async function listJobsChanged(
  tx: Tx,
  userId: string,
  pos: FeedPosition | null,
  limit: number,
): Promise<WithPosition<Job>[]> {
  // Bind userId only when the query uses it: an unreferenced parameter has no
  // inferable type and Postgres rejects the statement.
  const vals: unknown[] = pos ? [] : [userId];
  const scope = pos
    ? 'TRUE'
    : `((status = 'open' AND starts_at > now()) OR poster_id = $1
        OR id IN (SELECT job_id FROM applications WHERE worker_id = $1))`;
  const where = afterPosition(pos, vals);
  vals.push(limit);
  const { rows } = await tx.query<WithPosition<Job>>(
    `SELECT *, ${FEED_T} FROM jobs
     WHERE ${scope} AND ${where}
     ORDER BY updated_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

/** Applications the user made, or that were made to the user's jobs, changed after `pos`. */
export async function listApplicationsChanged(
  tx: Tx,
  userId: string,
  pos: FeedPosition | null,
  limit: number,
): Promise<WithPosition<Application>[]> {
  const vals: unknown[] = [userId];
  const where = afterPosition(pos, vals);
  vals.push(limit);
  const { rows } = await tx.query<WithPosition<Application>>(
    `SELECT *, ${FEED_T} FROM applications
     WHERE (worker_id = $1 OR job_id IN (SELECT id FROM jobs WHERE poster_id = $1))
       AND ${where}
     ORDER BY updated_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

/** Agreements the user is a party to, changed after `pos`. */
export async function listAgreementsChanged(
  tx: Tx,
  userId: string,
  pos: FeedPosition | null,
  limit: number,
): Promise<WithPosition<Agreement>[]> {
  const vals: unknown[] = [userId];
  const where = afterPosition(pos, vals);
  vals.push(limit);
  const { rows } = await tx.query<WithPosition<Agreement>>(
    `SELECT *, ${FEED_T} FROM agreements
     WHERE (worker_id = $1 OR poster_id = $1) AND ${where}
     ORDER BY updated_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

/** Ids of every agreement the user is a party to. */
export async function listAgreementIdsForUser(tx: Tx, userId: string): Promise<string[]> {
  const { rows } = await tx.query<{ id: string }>(
    'SELECT id FROM agreements WHERE worker_id = $1 OR poster_id = $1',
    [userId],
  );
  return rows.map((r) => r.id);
}

/** USSD and SMS users refer to a job by its short code (e.g. J4821). */
export async function findJobByShortCode(tx: Tx, code: string): Promise<Job | null> {
  const { rows } = await tx.query<Job>('SELECT * FROM jobs WHERE short_code = $1', [code.toUpperCase()]);
  return rows[0] ?? null;
}

/** Cancel a deleted user's open jobs and withdraw their pending applications. */
export async function releaseUserWork(tx: Tx, userId: string): Promise<{ jobsCancelled: number; applicationsWithdrawn: number }> {
  const jobsRes = await tx.query(
    `UPDATE jobs SET status = 'cancelled', updated_at = now() WHERE poster_id = $1 AND status = 'open'`,
    [userId],
  );
  // Pending applications to those cancelled jobs are closed too, so workers
  // see "rejected" rather than waiting on a poster who no longer exists.
  await tx.query(
    `UPDATE applications SET status = 'rejected', updated_at = now()
     WHERE status = 'pending' AND job_id IN (SELECT id FROM jobs WHERE poster_id = $1)`,
    [userId],
  );
  const appsRes = await tx.query(
    `UPDATE applications SET status = 'withdrawn', updated_at = now() WHERE worker_id = $1 AND status = 'pending'`,
    [userId],
  );
  return { jobsCancelled: jobsRes.rowCount ?? 0, applicationsWithdrawn: appsRes.rowCount ?? 0 };
}
