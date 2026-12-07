/**
 * Shared helpers for the *-live specs, which run against the real backend and
 * the shared dev PostgreSQL. Not a test file (no `.spec`), so Playwright does
 * not collect it.
 *
 * Under `next dev`, open the app as `localhost`: dev assets are refused to
 * `127.0.0.1`, so the page never hydrates and forms post natively.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export const APP = process.env.LIVE_APP_URL ?? 'http://localhost:3000';
export const API = process.env.LIVE_API_URL ?? 'http://127.0.0.1:3001';

export async function stackIsUp(): Promise<boolean> {
  try {
    const [api, web] = await Promise.all([fetch(`${API}/health`), fetch(`${APP}/signin`)]);
    return api.ok && web.ok;
  } catch {
    return false;
  }
}

export function sql(statement: string) {
  return execFileSync(
    'docker',
    ['exec', 'werk-postgres', 'psql', '-U', 'werk', '-d', 'werk', '-tAc', statement],
    { encoding: 'utf8' },
  ).trim();
}

let seq = 0;

/**
 * A unique Ghana mobile number per call (the backend persists users). The
 * counter keeps numbers distinct when several are made in the same millisecond.
 */
export function phone(prefix: string): string {
  const n = String((Date.now() + seq++) % 10_000_000).padStart(7, '0');
  return `${prefix}${n}`; // e.g. 024 + 7 digits = 10-digit local number
}

export function toE164(local: string): string {
  return `+233${local.slice(1)}`;
}

export async function call<T>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; key?: boolean } = {},
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.key ? { 'idempotency-key': randomUUID() } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Sign up (or in) through the API with the development OTP code. */
export async function signUp(local: string, role: 'worker' | 'poster') {
  const e164 = toE164(local);
  const req = await call<{ dev_code?: string }>('POST', '/v1/auth/otp/request', {
    body: { phone: e164 },
  });
  if (!req.dev_code) throw new Error('backend did not return dev_code; is it in development?');
  const tokens = await call<{ access_token: string; user: { id: string } }>(
    'POST',
    '/v1/auth/otp/verify',
    { body: { phone: e164, code: req.dev_code, role } },
  );
  return { token: tokens.access_token, id: tokens.user.id };
}

/** Make a user an admin, as an operator would: the API never grants it. */
export function promoteToAdmin(local: string) {
  return sql(`UPDATE users SET role = 'admin' WHERE phone = '${toE164(local)}' RETURNING role`);
}
