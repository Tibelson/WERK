/**
 * Session handling for the web app.
 *
 * Tokens live in an **httpOnly, sameSite cookie**, never in localStorage —
 * localStorage is readable by any script on the page, which makes one XSS a
 * full account takeover (auth-otp skill).
 *
 * The verification tier is deliberately *not* stored here. It changes when an
 * admin acts, so it is read from `GET /v1/me` rather than trusted from a cookie.
 */

import 'server-only';
import { cookies } from 'next/headers';

const ACCESS = 'werk_at';
const REFRESH = 'werk_rt';

export type Session = { accessToken: string };

const secure = process.env.NODE_ENV === 'production';

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const accessToken = jar.get(ACCESS)?.value;
  return accessToken ? { accessToken } : null;
}

export async function setSession(tokens: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}): Promise<void> {
  const jar = await cookies();
  jar.set(ACCESS, tokens.access_token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: tokens.expires_in,
  });
  jar.set(REFRESH, tokens.refresh_token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    // Refresh tokens outlive the access token; 30 days matches a course demo.
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(ACCESS);
  jar.delete(REFRESH);
}
