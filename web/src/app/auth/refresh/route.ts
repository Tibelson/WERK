import { NextResponse, type NextRequest } from 'next/server';
import { API_BASE_URL } from '@/lib/api/client';
import { requestRefresh, safeNext } from '@/lib/auth/refresh';
import { clientIpFrom } from '@/lib/api/forwarded';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  REFRESHED_GUARD_COOKIE,
  REFRESHED_GUARD_SECONDS,
  sessionCookies,
} from '@/lib/auth/session';

/**
 * `/auth/refresh?next=/profile`
 *
 * A page render that finds an expired access token comes here, because only a
 * route handler or server action may write cookies. Refreshes once, stores the
 * rotated pair in the same httpOnly cookies and sends the poster back to
 * `next` (same-site paths only). If the refresh is refused, both cookies are
 * cleared and the poster signs in again.
 */
export const dynamic = 'force-dynamic';

/**
 * A relative Location: behind a proxy, or reached as 127.0.0.1 vs localhost,
 * `req.url` can name a different host than the browser used, and the cookies
 * set here would then not travel with the next request.
 */
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

function toSignIn() {
  const res = seeOther('/signin');
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  res.cookies.delete(REFRESHED_GUARD_COOKIE);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get('next'));
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;

  // Sent back here within seconds of a successful refresh: the fresh token was
  // refused too. Stop rather than loop.
  if (!refreshToken || req.cookies.get(REFRESHED_GUARD_COOKIE)) return toSignIn();

  const result = await requestRefresh(refreshToken, {
    baseUrl: API_BASE_URL,
    clientIp: clientIpFrom(req.headers),
  });

  if (result.kind === 'rejected') return toSignIn();

  if (result.kind === 'unavailable') {
    // Keep the cookies: the refresh token may still be good once WERK is reachable.
    return new NextResponse(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>WERK</title><body style="background:#060708;color:#e9e9e9;font-family:system-ui,sans-serif;padding:2rem">' +
        '<h1 style="font-size:1.25rem">Could not reach WERK</h1>' +
        `<p>Check your connection, then <a style="color:#d5854d" href="${encodeURI(next)}">try again</a>.</p>`,
      {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      },
    );
  }

  const res = seeOther(next);
  for (const c of sessionCookies(result.pair)) res.cookies.set(c.name, c.value, c.options);
  res.cookies.set(REFRESHED_GUARD_COOKIE, '1', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: REFRESHED_GUARD_SECONDS,
  });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
