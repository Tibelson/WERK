import { SignJWT, jwtVerify } from 'jose';
import { randomUUID } from 'node:crypto';
import { config } from '../../platform/config.ts';
import { Unauthorized } from '../../platform/errors.ts';
import type { Role } from './repo.ts';

/**
 * Access and refresh tokens.
 *
 * The token carries the user id and role. It deliberately does **not** carry
 * the verification tier: that changes when an admin approves an ID, and a
 * token minted before the decision would still claim the old tier
 * (auth-otp skill). Tier is read from the database on each request that needs it.
 */

export type TokenClaims = { sub: string; role: Role; typ: 'access' | 'refresh'; exp: number };

function key(): Uint8Array {
  return new TextEncoder().encode(config().JWT_SECRET);
}

async function sign(sub: string, role: Role, typ: 'access' | 'refresh', ttl: number) {
  return new SignJWT({ role, typ })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(key());
}

export async function issueTokens(
  userId: string,
  role: Role,
): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
  const c = config();
  return {
    access_token: await sign(userId, role, 'access', c.ACCESS_TOKEN_TTL_SECONDS),
    refresh_token: await sign(userId, role, 'refresh', c.REFRESH_TOKEN_TTL_SECONDS),
    expires_in: c.ACCESS_TOKEN_TTL_SECONDS,
  };
}

export async function verifyToken(
  token: string,
  expected: 'access' | 'refresh',
): Promise<TokenClaims> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    const claims = payload as unknown as TokenClaims;
    // A refresh token must not be usable as an access token: without this
    // check, a long-lived token would authorise every request.
    if (claims.typ !== expected) throw new Unauthorized();
    if (!claims.sub) throw new Unauthorized();
    if (!Number.isFinite(claims.exp)) throw new Unauthorized();
    if (!['worker', 'poster', 'agent', 'admin'].includes(claims.role)) throw new Unauthorized();
    return { sub: String(payload.sub), role: claims.role, typ: claims.typ, exp: claims.exp };
  } catch {
    throw new Unauthorized();
  }
}
