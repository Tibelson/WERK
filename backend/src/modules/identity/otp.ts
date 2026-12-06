import { scrypt, randomInt, timingSafeEqual, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

/**
 * OTP code handling.
 *
 * The code is **never stored in plain text** (auth-otp skill) — only a salted
 * scrypt hash. scrypt is in node's standard library, so there is no native
 * build to break on a teammate's machine.
 *
 * A 6-digit code has only a million possibilities, so the real defence is the
 * short expiry plus the attempt cap, not the hash. The hash exists so a
 * database leak does not hand over live codes.
 */

const KEYLEN = 32;

export function generateCode(): string {
  // randomInt is cryptographically secure; Math.random is not.
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export async function hashCode(code: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(code, salt, KEYLEN);
  return `${salt}:${derived.toString('hex')}`;
}

/** Constant-time comparison, so a timing difference cannot leak the code. */
export async function verifyCode(code: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = await scryptAsync(code, salt, KEYLEN);
  const expected = Buffer.from(expectedHex, 'hex');
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(derived, expected);
}
