import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { config } from '../../platform/config.ts';
import { NotFound, NotAllowed, OtpInvalid, RateLimited, ConsentRequired } from '../../platform/errors.ts';
import { logger, maskPhone } from '../../platform/log.ts';
import * as repo from './repo.ts';
import { generateCode, hashCode, verifyCode } from './otp.ts';
import { issueTokens, verifyToken } from './tokens.ts';

/**
 * Public API of the IDENTITY module.
 *
 * Owns users, profiles, verifications and OTP codes. Nothing here ever logs a
 * phone number, an ID number or a code in plain text (AGENTS.md rule 8).
 */

export type { User, Verification, Role, Tier } from './repo.ts';
export { verifyToken, issueTokens } from './tokens.ts';

const phoneSchema = z.string().regex(/^\+233[0-9]{9}$/, 'Enter a Ghana phone number');

/**
 * Send a sign-in code.
 *
 * Returns the same shape whether or not the number is known: the response must
 * never disclose whether an account exists (auth-otp skill).
 *
 * `devCode` is returned only outside production, so the mock SMS provider can
 * be used for local development and the demo without a real aggregator.
 */
export async function requestOtp(
  tx: Tx,
  raw: { phone: string },
): Promise<{ retry_after_seconds: number; devCode?: string }> {
  const phone = phoneSchema.parse(raw.phone);
  const c = config();

  // Rate limit per number. The attempt cap on the code handles guessing; this
  // handles someone using WERK to send SMS at another person's phone.
  const since = new Date(Date.now() - 15 * 60_000);
  if ((await repo.countRecentOtps(tx, phone, since)) >= 5) throw new RateLimited();

  const code = generateCode();
  await repo.insertOtp(tx, {
    phone,
    codeHash: await hashCode(code),
    expiresAt: new Date(Date.now() + c.OTP_TTL_SECONDS * 1000),
  });

  // Masked, and the code is never logged at all.
  logger.info({ event: 'otp.requested', phone: maskPhone(phone) }, 'otp requested');

  return {
    retry_after_seconds: 60,
    ...(c.NODE_ENV === 'production' ? {} : { devCode: code }),
  };
}

const verifyInput = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^[0-9]{6}$/),
  role: z.enum(['worker', 'poster', 'agent']).optional(),
});

/**
 * Exchange a code for tokens, creating the user on first successful sign-in.
 *
 * A wrong code and an unknown number produce the same error, so the response
 * cannot be used to discover whether someone is registered.
 */
export async function verifyOtp(
  tx: Tx,
  raw: z.input<typeof verifyInput>,
): Promise<{ tokens: Awaited<ReturnType<typeof issueTokens>>; user: repo.User }> {
  const i = verifyInput.parse(raw);

  const otp = await repo.findLatestOtp(tx, i.phone);
  if (!otp) throw new OtpInvalid();

  if (otp.expires_at.getTime() < Date.now()) throw new OtpInvalid('That code has expired.');
  if (otp.attempts >= config().OTP_MAX_ATTEMPTS) throw new RateLimited();

  if (!(await verifyCode(i.code, otp.code_hash))) {
    await repo.bumpOtpAttempts(tx, otp.id);
    logger.warn({ event: 'otp.failed', phone: maskPhone(i.phone) }, 'otp verification failed');
    throw new OtpInvalid();
  }

  // Single use: consume before issuing, so a replayed request cannot reuse it.
  await repo.consumeOtp(tx, otp.id);

  const user =
    (await repo.findUserByPhone(tx, i.phone)) ??
    (await repo.insertUser(tx, { phone: i.phone, role: i.role ?? 'worker' }));

  logger.info(
    { event: 'otp.verified', userId: user.id, phone: maskPhone(i.phone) },
    'signed in',
  );

  return { tokens: await issueTokens(user.id, user.role), user };
}

/** Rotate a refresh token. The presented token's type is checked, not assumed. */
export async function refreshTokens(tx: Tx, refreshToken: string) {
  const claims = await verifyToken(refreshToken, 'refresh');
  const user = await repo.findUser(tx, claims.sub);
  if (!user) throw new NotFound('That account no longer exists.');
  return { tokens: await issueTokens(user.id, user.role), user };
}

// ───────────────────────────── verification ─────────────────────────────

const submitInput = z.object({
  userId: z.uuid(),
  idType: z.enum(['ghana_card', 'voter', 'passport']),
  idNumber: z.string().trim().min(4).max(64),
  imageKey: z.string().max(512).nullable().default(null),
  consent: z.boolean(),
});

/**
 * Submit an ID for review.
 *
 * Stores a **hash** of the ID number and never the number itself
 * (rules/database.md). Consent is explicit and recorded, as Act 843 requires.
 */
export async function submitVerification(
  tx: Tx,
  raw: z.input<typeof submitInput>,
): Promise<repo.Verification> {
  const i = submitInput.parse(raw);
  if (!i.consent) throw new ConsentRequired();

  const hash = createHash('sha256').update(i.idNumber.trim().toUpperCase()).digest('hex');
  const verification = await repo.insertVerification(tx, {
    userId: i.userId,
    idType: i.idType,
    idNumberHash: hash,
    imageKey: i.imageKey,
  });

  await repo.setTier(tx, i.userId, 'id_submitted');
  return verification;
}

/** Admin approves or rejects an ID. Always audited. */
export async function decideVerification(
  tx: Tx,
  args: {
    verificationId: string;
    adminId: string;
    decision: 'approve' | 'reject';
    reason?: string | null;
    requestId?: string | null;
  },
): Promise<repo.Verification> {
  const admin = await repo.findUser(tx, args.adminId);
  if (!admin || admin.role !== 'admin') throw new NotAllowed('Admins only.');

  const verification = await repo.findVerification(tx, args.verificationId);
  if (!verification) throw new NotFound('That submission no longer exists.');

  const status = args.decision === 'approve' ? 'approved' : 'rejected';
  const updated = await repo.decideVerificationRow(
    tx,
    args.verificationId,
    status,
    args.adminId,
    args.reason ?? null,
  );

  if (status === 'approved') await repo.setTier(tx, verification.user_id, 'id_verified');

  // "Who decided this?" must always be answerable (observability skill).
  await repo.writeAudit(tx, {
    actorId: args.adminId,
    actorRole: 'admin',
    action: `verification.${status}`,
    targetType: 'verification',
    targetId: args.verificationId,
    reason: args.reason ?? null,
    requestId: args.requestId ?? null,
  });

  return updated;
}

export {
  findUser as getUser,
  findUserByPhone as getUserByPhone,
  findWorkerStats as getWorkerStats,
  listVerifications,
  findVerification as getVerification,
  writeAudit,
  setTier,
  setWorkerRating,
  incrementJobsCompleted,
} from './repo.ts';
