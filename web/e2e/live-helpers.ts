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
import type { Page } from '@playwright/test';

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

/** A small real JPEG, made from the page, so the specs need no fixture file. */
export async function makeJpeg(page: Page): Promise<Buffer> {
  if (page.url() === 'about:blank') await page.goto(`${APP}/signin`);
  return page.screenshot({
    type: 'jpeg',
    quality: 40,
    clip: { x: 0, y: 0, width: 120, height: 80 },
  });
}

/** Submit an ID as a worker, multipart with a JPEG, as the apps send it. */
export async function submitId(
  token: string,
  jpeg: Buffer,
  idType: 'ghana_card' | 'voter' | 'passport' = 'ghana_card',
): Promise<{ id: string; status: string; has_image: boolean }> {
  const form = new FormData();
  form.set('id_type', idType);
  form.set('id_number', 'GHA-000000000-0');
  form.set('consent', 'true');
  form.set('image', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'id.jpg');
  const res = await fetch(`${API}/v1/verifications`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const text = await res.text();
  if (res.status !== 202) throw new Error(`POST /v1/verifications → ${res.status} ${text}`);
  return JSON.parse(text);
}
