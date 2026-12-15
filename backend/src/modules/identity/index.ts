import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Tx } from '../../platform/db/pool.ts';
import { config } from '../../platform/config.ts';
import {
  NotFound,
  NotAllowed,
  OtpInvalid,
  RateLimited,
  ConsentRequired,
  PhoneTaken,
} from '../../platform/errors.ts';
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

export type { User, Verification, Role, Tier, WorkerStats, RegisteredWorkerRow } from './repo.ts';
export { verifyToken, issueTokens } from './tokens.ts';

const phoneSchema = z.string().regex(/^\+233[0-9]{9}$/, 'Enter a Ghana phone number');

/**
 * Send a sign-in code.
 *
 * Returns the same shape whether or not the number is known: the response must
 * never disclose whether an account exists (auth-otp skill).
 *
 * The caller sends `code` by SMS **after** this transaction commits (providers
 * are never called inside a transaction, ADR-001) and must never log it.
 * `devCode` is the same code, returned only outside production so local
 * development and the demo work without a real aggregator.
 */
export async function requestOtp(
  tx: Tx,
  raw: { phone: string },
): Promise<{ retry_after_seconds: number; phone: string; code: string; devCode?: string }> {
  const phone = phoneSchema.parse(raw.phone);
  const c = config();

  // Rate limit per number. The attempt cap on the code handles guessing; this
  // handles someone using WERK to send SMS at another person's phone.
  const since = new Date(Date.now() - 15 * 60_000);
  if ((await repo.countRecentOtps(tx, phone, since)) >= 5) throw new RateLimited();

  // A daily ceiling across all numbers: each code is an SMS we pay for, and a
  // script spraying codes at premium-rate numbers (toll fraud) would otherwise
  // be limited only per number.
  const day = new Date(Date.now() - 24 * 60 * 60_000);
  if ((await repo.countOtpsSince(tx, day)) >= c.OTP_DAILY_LIMIT) {
    logger.error({ event: 'otp.daily_limit_reached', limit: c.OTP_DAILY_LIMIT }, 'daily sign-in code limit reached');
    throw new RateLimited('Sign-in is busy right now. Please try again later.');
  }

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
    phone,
    code,
    ...(c.NODE_ENV === 'production' ? {} : { devCode: code }),
  };
}

const verifyInput = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^[0-9]{6}$/),
  role: z.enum(['worker', 'poster', 'agent']).optional(),
  inviteCode: z.string().max(64).optional(),
});

/** The code that unlocks agent sign-up, or null when agent sign-up is closed. */
export function agentInviteCode(): string | null {
  const c = config();
  return c.AGENT_INVITE_CODE ?? (c.NODE_ENV === 'production' ? null : 'WERK-AGENT-DEMO');
}

function inviteMatches(given: string | undefined): boolean {
  const want = agentInviteCode();
  if (!want || !given) return false;
  const a = Buffer.from(given.trim().toUpperCase());
  const b = Buffer.from(want.toUpperCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

export type VerifyOtpResult =
  | { ok: true; tokens: Awaited<ReturnType<typeof issueTokens>>; user: repo.User }
  | { ok: false; error: OtpInvalid | RateLimited | NotAllowed };

/**
 * Exchange a code for tokens, creating the user on first successful sign-in.
 *
 * A wrong code and an unknown number produce the same error, so the response
 * cannot be used to discover whether someone is registered.
 *
 * A failed attempt is **returned, not thrown**: throwing would roll back the
 * transaction and with it the attempt count, so the cap would never take
 * effect and a 6-digit code could be guessed until it expired. The caller
 * commits, then raises `error`.
 */
export async function verifyOtp(tx: Tx, raw: z.input<typeof verifyInput>): Promise<VerifyOtpResult> {
  const i = verifyInput.parse(raw);

  const otp = await repo.findLatestOtp(tx, i.phone);
  if (!otp) return { ok: false, error: new OtpInvalid() };

  if (otp.expires_at.getTime() < Date.now()) return { ok: false, error: new OtpInvalid('That code has expired.') };
  if (otp.attempts >= config().OTP_MAX_ATTEMPTS) return { ok: false, error: new RateLimited() };

  if (!(await verifyCode(i.code, otp.code_hash))) {
    await repo.bumpOtpAttempts(tx, otp.id);
    logger.warn({ event: 'otp.failed', phone: maskPhone(i.phone) }, 'otp verification failed');
    return { ok: false, error: new OtpInvalid() };
  }

  // Agents register other people, so becoming one is invite-only. Checked
  // after the code is proven (so the invite cannot be guessed without the
  // phone) and before it is consumed (so a typo does not burn the OTP). A wrong
  // invite counts as an attempt, so invites cannot be guessed without limit.
  const existing = await repo.findUserByPhone(tx, i.phone);
  if (!existing && i.role === 'agent' && !inviteMatches(i.inviteCode)) {
    await repo.bumpOtpAttempts(tx, otp.id);
    logger.warn({ event: 'otp.agent_invite_refused', phone: maskPhone(i.phone) }, 'agent sign-up without a valid invite');
    return { ok: false, error: new NotAllowed('That agent invite code is not right. Ask your WERK coordinator.') };
  }

  // Single use: consume before issuing, so a replayed request cannot reuse it.
  await repo.consumeOtp(tx, otp.id);

  let user = existing ?? (await repo.insertUser(tx, { phone: i.phone, role: i.role ?? 'worker' }));

  // A correct OTP proves the phone is theirs: this is how an agent-registered
  // worker confirms their account (architecture.md §8.2).
  if (!user.confirmed_at && (await repo.confirmUser(tx, user.id))) {
    user = (await repo.findUser(tx, user.id))!;
  }

  logger.info(
    { event: 'otp.verified', userId: user.id, phone: maskPhone(i.phone) },
    'signed in',
  );

  return { ok: true, tokens: await issueTokens(user.id, user.role), user };
}

/** Rotate a refresh token. The presented token's type is checked, not assumed. */
export async function refreshTokens(tx: Tx, refreshToken: string) {
  const claims = await verifyToken(refreshToken, 'refresh');
  const user = await repo.findUser(tx, claims.sub);
  if (!user || user.deleted_at) throw new NotFound('That account no longer exists.');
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

// ─────────────────────────────── profile ───────────────────────────────

/** Mirrors the `Category` enum in openapi.yaml. */
export const CATEGORIES = [
  'hospitality',
  'events',
  'retail',
  'cleaning',
  'moving',
  'errands',
  'stocktaking',
  'other',
] as const;

const categorySchema = z.enum(CATEGORIES);

const updateMeInput = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    area: z.string().trim().min(1).max(80).optional(),
    lang: z.enum(['en']).optional(),
    categories: z
      .array(categorySchema)
      .max(5)
      .refine((a) => new Set(a).size === a.length, 'Each category once')
      .optional(),
    bio: z.string().trim().max(280).nullable().optional(),
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, 'Nothing to change');

/** Edit the signed-in user's own profile. Phone and role never change here. */
export async function updateMe(tx: Tx, userId: string, raw: unknown): Promise<repo.User> {
  const i = updateMeInput.parse(raw);
  const user = await repo.findUser(tx, userId);
  if (!user) throw new NotFound();

  await repo.updateUserFields(tx, userId, { name: i.name, area: i.area, lang: i.lang });
  // Worker fields only mean something on a worker profile; ignored otherwise
  // (as the contract says) rather than rejected.
  if (user.role === 'worker' || user.role === 'agent') {
    await repo.updateWorkerProfile(tx, userId, { categories: i.categories, bio: i.bio });
  }
  return (await repo.findUser(tx, userId))!;
}

// ──────────────────────────── agent registration ────────────────────────────

const registerInput = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  phone: phoneSchema,
  name: z.string().trim().min(1).max(80),
  area: z.string().trim().min(1).max(80),
  categories: z.array(categorySchema).min(1).max(5),
  consent: z.boolean(),
  requestId: z.string().nullable().optional(),
});

/**
 * An agent registers a worker who has no smartphone (architecture.md §8.2).
 *
 * The account starts **unconfirmed**: it activates only when the worker proves
 * the phone is theirs (OTP sign-in or USSD), so an agent cannot sign someone
 * up without their knowledge. Every registration is audited.
 *
 * Callers send the worker an SMS asking them to confirm, after commit.
 */
export async function registerWorker(
  tx: Tx,
  raw: z.input<typeof registerInput>,
): Promise<repo.User & { categories: string[] }> {
  const i = registerInput.parse(raw);

  const agent = await repo.findUser(tx, i.agentId);
  if (!agent || agent.role !== 'agent') throw new NotAllowed('Only agents can register workers.');
  if (!i.consent) throw new ConsentRequired('The worker must agree before you register them.');
  if (await repo.findUserByPhone(tx, i.phone)) throw new PhoneTaken();

  const user = await repo.insertAgentWorker(tx, {
    id: i.id,
    phone: i.phone,
    name: i.name,
    area: i.area,
    agentId: i.agentId,
    categories: i.categories,
  });

  await repo.writeAudit(tx, {
    actorId: i.agentId,
    actorRole: 'agent',
    action: 'worker.registered',
    targetType: 'user',
    targetId: user.id,
    requestId: i.requestId ?? null,
  });
  logger.info(
    { event: 'agent.registered_worker', agentId: i.agentId, userId: user.id, phone: maskPhone(i.phone) },
    'agent registered a worker',
  );

  return { ...user, categories: i.categories };
}

/** Workers this agent registered. */
export async function listRegisteredWorkers(
  tx: Tx,
  agentId: string,
  limit: number,
  before: { t: string; id: string } | null,
) {
  const agent = await repo.findUser(tx, agentId);
  if (!agent || agent.role !== 'agent') throw new NotAllowed('Agents only.');
  return repo.listWorkersByAgent(tx, agentId, limit, before);
}

export { confirmUser } from './repo.ts';

// ──────────────────────────────── USSD ────────────────────────────────

/**
 * The worker behind a USSD session, created on their first apply.
 *
 * The aggregator vouches for the number (the session runs on that SIM), so no
 * OTP is needed, and the account starts at the "phone" tier like every other
 * sign-up (architecture.md §7). Viewing menus never creates anything.
 *
 * An agent-registered number that has not confirmed yet is refused: its owner
 * must first say the registration was theirs (My account → confirm).
 */
export async function ussdWorker(tx: Tx, rawPhone: string): Promise<repo.User> {
  const phone = phoneSchema.parse(rawPhone);
  const existing = await repo.findUserByPhone(tx, phone);
  if (existing) {
    if (!existing.confirmed_at) {
      throw new NotAllowed('Confirm your WERK account first: dial again and choose 5.');
    }
    return existing;
  }
  return repo.insertUser(tx, { phone, role: 'worker', createdVia: 'ussd' });
}

/**
 * The owner of an agent-registered number answers the consent question.
 * Yes activates the account; no removes it. Both are audited.
 */
export async function answerRegistration(
  tx: Tx,
  args: { phone: string; accept: boolean },
): Promise<'confirmed' | 'removed' | 'nothing_pending'> {
  const user = await repo.findUserByPhone(tx, phoneSchema.parse(args.phone));
  if (!user || user.confirmed_at) return 'nothing_pending';

  if (args.accept) {
    await repo.confirmUser(tx, user.id);
  } else {
    await repo.deleteUnconfirmedAgentUser(tx, user.id);
  }
  if (user.agent_id) {
    await repo.writeAudit(tx, {
      actorId: user.agent_id,
      actorRole: 'agent',
      action: args.accept ? 'worker.registration_confirmed' : 'worker.registration_declined',
      targetType: 'user',
      targetId: user.id,
    });
  }
  return args.accept ? 'confirmed' : 'removed';
}

// ───────────────────────────── account deletion ─────────────────────────────

/**
 * Erase the account holder's personal data (Act 843), keeping the row that
 * finished agreements, payments, reports and ratings point at. Runs inside the
 * caller's transaction, after the other modules have released the user's open
 * work. Audited. Returns ID image keys to delete from storage after commit.
 */
export async function eraseAccount(
  tx: Tx,
  args: { userId: string; requestId?: string | null },
): Promise<{ imageKeys: string[] }> {
  const user = await repo.findUser(tx, args.userId);
  if (!user || user.deleted_at) throw new NotFound('That account no longer exists.');
  const { imageKeys, phone } = await repo.eraseUser(tx, args.userId);
  await repo.writeAudit(tx, {
    actorId: args.userId,
    actorRole: user.role,
    action: 'account.deleted',
    targetType: 'user',
    targetId: args.userId,
    requestId: args.requestId ?? null,
  });
  logger.info(
    { event: 'account.deleted', userId: args.userId, phone: phone ? maskPhone(phone) : null, images: imageKeys.length },
    'account deleted',
  );
  return { imageKeys };
}

export { isActiveUser } from './repo.ts';
