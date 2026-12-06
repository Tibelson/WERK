import type { Tx } from '../../platform/db/pool.ts';

/**
 * The only file with SQL for the identity module's tables:
 * users, worker_profiles, poster_profiles, verifications, otp_codes.
 */

export type Role = 'worker' | 'poster' | 'agent' | 'admin';
export type Tier = 'phone' | 'id_submitted' | 'id_verified';

export type User = {
  id: string;
  phone: string;
  name: string | null;
  role: Role;
  verification_tier: Tier;
  area: string | null;
  lang: string;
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

export type WorkerStats = { rating_avg: number | null; jobs_completed: number };

export async function findWorkerStats(tx: Tx, userId: string): Promise<WorkerStats | null> {
  const { rows } = await tx.query<WorkerStats>(
    'SELECT rating_avg, jobs_completed FROM worker_profiles WHERE user_id = $1',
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
): Promise<Verification[]> {
  const { rows } = await tx.query<Verification>(
    'SELECT * FROM verifications WHERE status = $1 ORDER BY created_at LIMIT $2',
    [status, limit],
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
