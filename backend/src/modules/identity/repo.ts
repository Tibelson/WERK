import type { Tx } from '../../platform/db/pool.ts';
import { afterPage, pageT, type PagePosition, type Paged } from '../../platform/db/keyset.ts';

/**
 * The only file with SQL for the identity module's tables:
 * users, worker_profiles, poster_profiles, verifications, otp_codes.
 */

export type Role = 'worker' | 'poster' | 'agent' | 'admin';
export type Tier = 'phone' | 'id_submitted' | 'id_verified';

export type User = {
  id: string;
  /** NULL only after the account was deleted (`deleted_at`). */
  phone: string;
  name: string | null;
  role: Role;
  verification_tier: Tier;
  area: string | null;
  lang: string;
  created_via: 'app' | 'web' | 'ussd' | 'agent';
  agent_id: string | null;
  /** NULL only for an agent-registered worker who has not yet proved the phone is theirs. */
  confirmed_at: Date | null;
  /** Set when the account holder deleted the account; phone is then NULL. */
  deleted_at: Date | null;
  created_at: Date;
};

export type Verification = {
  id: string;
  user_id: string;
  id_type: 'ghana_card' | 'voter' | 'passport';
  image_key: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
};

export async function findUserByPhone(tx: Tx, phone: string): Promise<User | null> {
  const { rows } = await tx.query<User>('SELECT * FROM users WHERE phone = $1', [phone]);
  return rows[0] ?? null;
}

export async function findUser(tx: Tx, id: string): Promise<User | null> {
  const { rows } = await tx.query<User>('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function insertUser(
  tx: Tx,
  u: { phone: string; role: Role; name?: string | null; createdVia?: string },
): Promise<User> {
  const { rows } = await tx.query<User>(
    `INSERT INTO users (phone, name, role, created_via) VALUES ($1,$2,$3,$4) RETURNING *`,
    [u.phone, u.name ?? null, u.role, u.createdVia ?? 'web'],
  );
  const user = rows[0]!;
  // Give the user the profile their role implies, so later reads never have to
  // cope with a half-created account.
  if (u.role === 'worker' || u.role === 'agent') {
    await tx.query('INSERT INTO worker_profiles (user_id) VALUES ($1)', [user.id]);
  } else if (u.role === 'poster') {
    await tx.query(`INSERT INTO poster_profiles (user_id, type) VALUES ($1, 'individual')`, [
      user.id,
    ]);
  }
  return user;
}

export async function setTier(tx: Tx, userId: string, tier: Tier): Promise<void> {
  await tx.query('UPDATE users SET verification_tier = $2, updated_at = now() WHERE id = $1', [
    userId,
    tier,
  ]);
}

export type WorkerStats = {
  rating_avg: number | null;
  jobs_completed: number;
  categories: string[];
  bio: string | null;
};

export async function findWorkerStats(tx: Tx, userId: string): Promise<WorkerStats | null> {
  const { rows } = await tx.query<WorkerStats>(
    // numeric comes back from pg as a string; cast so callers get a number.
    'SELECT rating_avg::float8 AS rating_avg, jobs_completed, categories, bio FROM worker_profiles WHERE user_id = $1',
    [userId],
  );
  return rows[0] ?? null;
}

// ──────────────────────────────── OTP ────────────────────────────────

export async function insertOtp(
  tx: Tx,
  o: { phone: string; codeHash: string; expiresAt: Date },
): Promise<void> {
  await tx.query('INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1,$2,$3)', [
    o.phone,
    o.codeHash,
    o.expiresAt,
  ]);
}

export type OtpRow = {
  id: string;
  code_hash: string;
  expires_at: Date;
  consumed_at: Date | null;
  attempts: number;
};

/** The newest unconsumed code for this number. */
export async function findLatestOtp(tx: Tx, phone: string): Promise<OtpRow | null> {
  const { rows } = await tx.query<OtpRow>(
    `SELECT id, code_hash, expires_at, consumed_at, attempts FROM otp_codes
     WHERE phone = $1 AND consumed_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [phone],
  );
  return rows[0] ?? null;
}

export async function consumeOtp(tx: Tx, id: string): Promise<void> {
  await tx.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [id]);
}

export async function bumpOtpAttempts(tx: Tx, id: string): Promise<number> {
  const { rows } = await tx.query<{ attempts: number }>(
    'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts',
    [id],
  );
  return rows[0]?.attempts ?? 0;
}

/** How many codes this number asked for recently — the rate-limit input. */
export async function countRecentOtps(tx: Tx, phone: string, since: Date): Promise<number> {
  const { rows } = await tx.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM otp_codes WHERE phone = $1 AND created_at > $2',
    [phone, since],
  );
  return rows[0]?.n ?? 0;
}

// ──────────────────────────── verifications ────────────────────────────

export async function insertVerification(
  tx: Tx,
  v: {
    userId: string;
    idType: Verification['id_type'];
    idNumberHash: string;
    imageKey: string | null;
  },
): Promise<Verification> {
  const { rows } = await tx.query<Verification>(
    `INSERT INTO verifications (user_id, id_type, id_number_hash, image_key, consent_at)
     VALUES ($1,$2,$3,$4, now()) RETURNING *`,
    [v.userId, v.idType, v.idNumberHash, v.imageKey],
  );
  return rows[0]!;
}

export async function findVerification(tx: Tx, id: string): Promise<Verification | null> {
  const { rows } = await tx.query<Verification>('SELECT * FROM verifications WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listVerifications(
  tx: Tx,
  status: Verification['status'],
  limit: number,
  after: PagePosition | null = null,
): Promise<Paged<Verification>[]> {
  // Oldest first: the queue is worked in the order people submitted.
  const vals: unknown[] = [status];
  const where = afterPage('created_at', 'asc', after, vals);
  vals.push(limit);
  const { rows } = await tx.query<Paged<Verification>>(
    `SELECT *, ${pageT('created_at')} FROM verifications WHERE status = $1 AND ${where}
     ORDER BY created_at, id LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

export async function decideVerificationRow(
  tx: Tx,
  id: string,
  status: 'approved' | 'rejected',
  reviewedBy: string,
  reason: string | null,
): Promise<Verification> {
  const { rows } = await tx.query<Verification>(
    `UPDATE verifications SET status = $2, reviewed_by = $3, reason = $4,
            reviewed_at = now(), updated_at = now()
     WHERE id = $1 RETURNING *`,
    [id, status, reviewedBy, reason],
  );
  return rows[0]!;
}

// ──────────────────────────────── audit ────────────────────────────────

/**
 * Append-only record of who did what. Required for every admin and agent
 * action (observability skill).
 */
export async function writeAudit(
  tx: Tx,
  a: {
    actorId: string;
    actorRole: Role;
    action: string;
    targetType: string;
    targetId: string;
    reason?: string | null;
    requestId?: string | null;
  },
): Promise<void> {
  await tx.query(
    `INSERT INTO audit_log (actor_id, actor_role, action, target_type, target_id, reason, request_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [a.actorId, a.actorRole, a.action, a.targetType, a.targetId, a.reason ?? null, a.requestId ?? null],
  );
}

/**
 * Store a worker's rating average.
 *
 * Exposed because `worker_profiles` belongs to identity: the notifications
 * module owns `ratings` and computes the average, then asks identity to store
 * it rather than writing to a table it does not own (ADR-001 §10).
 */
export async function setWorkerRating(
  tx: Tx,
  userId: string,
  average: number | null,
): Promise<void> {
  await tx.query(
    'UPDATE worker_profiles SET rating_avg = $2, updated_at = now() WHERE user_id = $1',
    [userId, average],
  );
}

/** Increment a worker's completed-jobs count, called when work completes. */
export async function incrementJobsCompleted(tx: Tx, userId: string): Promise<void> {
  await tx.query(
    'UPDATE worker_profiles SET jobs_completed = jobs_completed + 1, updated_at = now() WHERE user_id = $1',
    [userId],
  );
}

// ─────────────────────────────── profile ───────────────────────────────

const USER_COLS = ['name', 'area', 'lang'] as const;

/** Change only the fields given. Column names come from a fixed list, never from input. */
export async function updateUserFields(
  tx: Tx,
  userId: string,
  f: { name?: string; area?: string; lang?: string },
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [userId];
  for (const col of USER_COLS) {
    if (f[col] === undefined) continue;
    vals.push(f[col]);
    sets.push(`${col} = $${vals.length}`);
  }
  if (sets.length === 0) return;
  await tx.query(`UPDATE users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals);
}

export async function updateWorkerProfile(
  tx: Tx,
  userId: string,
  f: { categories?: string[]; bio?: string | null },
): Promise<void> {
  const sets: string[] = [];
  const vals: unknown[] = [userId];
  if (f.categories !== undefined) {
    vals.push(f.categories);
    sets.push(`categories = $${vals.length}`);
  }
  if (f.bio !== undefined) {
    vals.push(f.bio);
    sets.push(`bio = $${vals.length}`);
  }
  if (sets.length === 0) return;
  await tx.query(
    `UPDATE worker_profiles SET ${sets.join(', ')}, updated_at = now() WHERE user_id = $1`,
    vals,
  );
}

// ──────────────────────────── agent registration ────────────────────────────

/** An unconfirmed worker created by an agent. The id is the client op id. */
export async function insertAgentWorker(
  tx: Tx,
  w: { id: string; phone: string; name: string; area: string; agentId: string; categories: string[] },
): Promise<User> {
  const { rows } = await tx.query<User>(
    `INSERT INTO users (id, phone, name, area, role, created_via, agent_id, confirmed_at)
     VALUES ($1,$2,$3,$4,'worker','agent',$5,NULL) RETURNING *`,
    [w.id, w.phone, w.name, w.area, w.agentId],
  );
  await tx.query('INSERT INTO worker_profiles (user_id, categories) VALUES ($1,$2)', [
    w.id,
    w.categories,
  ]);
  return rows[0]!;
}

/** Mark the phone as proven. A no-op for anyone already confirmed. */
export async function confirmUser(tx: Tx, userId: string): Promise<boolean> {
  const { rowCount } = await tx.query(
    'UPDATE users SET confirmed_at = now(), updated_at = now() WHERE id = $1 AND confirmed_at IS NULL',
    [userId],
  );
  return (rowCount ?? 0) > 0;
}

export type RegisteredWorkerRow = User & { categories: string[]; page_t: string };

/** Workers an agent registered, newest first, keyset-paged on (created_at, id). */
export async function listWorkersByAgent(
  tx: Tx,
  agentId: string,
  limit: number,
  before: { t: string; id: string } | null,
): Promise<RegisteredWorkerRow[]> {
  const vals: unknown[] = [agentId];
  let where = '';
  if (before) {
    vals.push(before.t, before.id);
    where = 'AND (u.created_at, u.id) < ($2::timestamptz, $3::uuid)';
  }
  vals.push(limit);
  const { rows } = await tx.query<RegisteredWorkerRow>(
    `SELECT u.*, coalesce(w.categories, '{}') AS categories,
            to_char(u.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS page_t
     FROM users u LEFT JOIN worker_profiles w ON w.user_id = u.id
     WHERE u.agent_id = $1 ${where}
     ORDER BY u.created_at DESC, u.id DESC LIMIT $${vals.length}`,
    vals,
  );
  return rows;
}

/** Remove an agent-registered account its owner declined. Only while unconfirmed. */
export async function deleteUnconfirmedAgentUser(tx: Tx, userId: string): Promise<boolean> {
  const { rowCount } = await tx.query(
    `DELETE FROM users WHERE id = $1 AND confirmed_at IS NULL AND created_via = 'agent'`,
    [userId],
  );
  return (rowCount ?? 0) > 0;
}

/** Sign-in codes issued since `since`, across every number (the daily SMS cap). */
export async function countOtpsSince(tx: Tx, since: Date): Promise<number> {
  const { rows } = await tx.query<{ n: number }>('SELECT count(*)::int AS n FROM otp_codes WHERE created_at > $1', [since]);
  return rows[0]?.n ?? 0;
}

/**
 * Erase a person's data, keeping the row other records point at. Returns the
 * object keys of their ID images so the caller can delete them after commit.
 */
export async function eraseUser(tx: Tx, userId: string): Promise<{ imageKeys: string[]; phone: string | null }> {
  const { rows: before } = await tx.query<{ phone: string | null }>('SELECT phone FROM users WHERE id = $1 FOR UPDATE', [userId]);
  const phone = before[0]?.phone ?? null;

  const { rows: imgs } = await tx.query<{ image_key: string }>(
    'DELETE FROM verifications WHERE user_id = $1 AND image_key IS NOT NULL RETURNING image_key',
    [userId],
  );
  await tx.query('DELETE FROM verifications WHERE user_id = $1', [userId]);
  if (phone) await tx.query('DELETE FROM otp_codes WHERE phone = $1', [phone]);
  await tx.query(
    `UPDATE worker_profiles SET bio = NULL, categories = '{}', updated_at = now() WHERE user_id = $1`,
    [userId],
  );
  await tx.query(
    `UPDATE poster_profiles SET business_name = NULL, updated_at = now() WHERE user_id = $1`,
    [userId],
  );
  await tx.query(
    `UPDATE users SET phone = NULL, name = NULL, area = NULL, verification_tier = 'phone',
            deleted_at = now(), updated_at = now()
     WHERE id = $1`,
    [userId],
  );
  return { imageKeys: imgs.map((r) => r.image_key), phone };
}

/** True when the account exists and has not been deleted. */
export async function isActiveUser(tx: Tx, userId: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL', [userId]);
  return rows.length > 0;
}
