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

export const ACCESS_COOKIE = 'werk_at';
export const REFRESH_COOKIE = 'werk_rt';
/**
 * Set for a few seconds after `/auth/refresh` refreshes. If the same browser
 * is sent there again inside that window, the fresh token was refused too, so
 * it signs out instead of looping.
 */
export const REFRESHED_GUARD_COOKIE = 'werk_rf';
export const REFRESHED_GUARD_SECONDS = 20;

export type Session = { accessToken: string };

const secure = process.env.NODE_ENV === 'production';

type CookieOptions = {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: '/';
  maxAge: number;
};

/** The two session cookies for a token pair: same flags wherever they are written. */
export function sessionCookies(tokens: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}): Array<{ name: string; value: string; options: CookieOptions }> {
  const base = { httpOnly: true, sameSite: 'lax', secure, path: '/' } as const;
  return [
    { name: ACCESS_COOKIE, value: tokens.access_token, options: { ...base, maxAge: tokens.expires_in } },
    {
      name: REFRESH_COOKIE,
      value: tokens.refresh_token,
      // Refresh tokens outlive the access token; 30 days matches a course demo.
      options: { ...base, maxAge: 60 * 60 * 24 * 30 },
    },
  ];
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  return accessToken ? { accessToken } : null;
}

export async function getRefreshToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(REFRESH_COOKIE)?.value || null;
}

export async function setSession(tokens: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}): Promise<void> {
  const jar = await cookies();
  for (const c of sessionCookies(tokens)) jar.set(c.name, c.value, c.options);
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

/**
 * True in a server action or route handler, false while a server component
 * renders. Probes by re-writing the refresh cookie with its current value,
 * which changes nothing where writing is allowed and throws where it is not.
 * Used before a refresh, because a refresh spends the old token: finding out
 * afterwards that the new pair cannot be stored would sign the poster out.
 */
export async function canWriteCookies(): Promise<boolean> {
  const jar = await cookies();
  const current = jar.get(REFRESH_COOKIE)?.value;
  if (!current) return false;
  try {
    const [, refresh] = sessionCookies({ access_token: '', refresh_token: current, expires_in: 0 });
    jar.set(refresh!.name, refresh!.value, refresh!.options);
    return true;
  } catch {
    return false;
  }
}
