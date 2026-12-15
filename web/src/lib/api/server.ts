/**
 * API access for server components and server actions.
 *
 * Always go through `authedApi()` rather than the bare client, so no page can
 * accidentally call a protected endpoint without a token — which is the bug
 * that otherwise shows up as a confusing error state instead of a redirect.
 *
 * It also keeps the poster signed in past the 15-minute access token: a 401
 * (or a missing access cookie) with a refresh cookie present refreshes once and
 * retries once. See `lib/auth/refresh.ts` for the rules.
 */

import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { API_BASE_URL, createApiClient } from './client';
import { clientIpFrom, withClientIp } from './forwarded';
import {
  canWriteCookies,
  clearSession,
  getRefreshToken,
  getSession,
  setSession,
} from '@/lib/auth/session';
import {
  decideOnUnauthorized,
  refreshUrl,
  requestRefresh,
  singleFlight,
  type UnauthorizedDecision,
} from '@/lib/auth/refresh';

type AuthedOptions = {
  /**
   * The page's own path, when called while rendering a server component.
   * Pages cannot write cookies, so an expired token sends the poster through
   * `/auth/refresh?next=<from>` and back. Leave it out in server actions: they
   * refresh in place.
   */
  from?: string;
};

/** The visitor's IP from the incoming request, or null outside a request. */
async function visitorIp(): Promise<string | null> {
  try {
    return clientIpFrom(await headers());
  } catch {
    return null;
  }
}

/** fetch that adds `X-Forwarded-For: <visitor ip>` and nothing else. */
function forwardingFetch(ip: string | null) {
  return (request: Request) => {
    withClientIp(request.headers, ip);
    return fetch(request);
  };
}

/**
 * For calls that need no session (sign-in). Forwards the visitor's IP so the
 * API's per-IP limit on sign-in codes counts each visitor, not this server.
 */
export async function publicApi() {
  return createApiClient({ fetch: forwardingFetch(await visitorIp()) });
}

/**
 * One refresh per incoming request, shared by every `authedApi()` client the
 * request creates (React `cache` is scoped to the request). Resolves to the
 * new access token, or null when the session is over.
 */
const requestRefresher = cache(() =>
  singleFlight(async (): Promise<string | null | 'unavailable'> => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return null;
    const result = await requestRefresh(refreshToken, {
      baseUrl: API_BASE_URL,
      clientIp: await visitorIp(),
    });
    if (result.kind === 'ok') {
      await setSession(result.pair);
      return result.pair.access_token;
    }
    if (result.kind === 'rejected') {
      await clearSession();
      return null;
    }
    return 'unavailable';
  }),
);

async function act(decision: UnauthorizedDecision, from: string | undefined): Promise<never> {
  if (decision === 'redirect-to-refresh') redirect(refreshUrl(from ?? '/jobs'));
  // 'sign-in': clear the cookies where we are allowed to; in a page render the
  // stale cookies are harmless and the next sign-in overwrites them.
  if (await canWriteCookies()) await clearSession();
  redirect('/signin');
}

/** Client carrying the signed-in user's token. Redirects to sign-in if absent. */
export async function authedApi(opts: AuthedOptions = {}) {
  const session = await getSession();
  const hasRefreshToken = !!(await getRefreshToken());
  const ip = await visitorIp();
  // Explicit `from` means "rendering a page". Otherwise probe, but only once a
  // 401 makes it matter: the probe writes a Set-Cookie header.
  let writableMemo: boolean | undefined;
  const writable = async () => (writableMemo ??= opts.from ? false : await canWriteCookies());

  let accessToken = session?.accessToken;

  // Taken once per client too, so the single flight holds even where React's
  // request cache is not active.
  const refresher = requestRefresher();
  const refreshNow = async (): Promise<string | null> => {
    const token = await refresher();
    if (token === null) redirect('/signin');
    if (token === 'unavailable') return null;
    return token;
  };

  if (!accessToken) {
    // The access cookie expired (its maxAge is the token lifetime).
    const decision = decideOnUnauthorized({
      status: 401,
      hasRefreshToken,
      alreadyRetried: false,
      canSetCookies: hasRefreshToken && (await writable()),
    });
    if (decision !== 'refresh-and-retry') await act(decision, opts.from);
    accessToken = (await refreshNow()) ?? undefined;
    if (!accessToken) redirect('/signin');
  }

  const authFetch = async (request: Request): Promise<Response> => {
    const spare = request.clone();
    const send = (req: Request, token: string) => {
      req.headers.set('Authorization', `Bearer ${token}`);
      return forwardingFetch(ip)(req);
    };

    const first = await send(request, accessToken!);
    const decision = decideOnUnauthorized({
      status: first.status,
      hasRefreshToken,
      alreadyRetried: false,
      canSetCookies: first.status === 401 && hasRefreshToken && (await writable()),
    });
    if (decision === 'use-response') return first;
    if (decision !== 'refresh-and-retry') return act(decision, opts.from);

    const fresh = await refreshNow();
    // API unreachable for the refresh: show the original 401 as an error
    // rather than signing out over a network blip.
    if (!fresh) return first;
    accessToken = fresh;

    const second = await send(spare, fresh);
    const after = decideOnUnauthorized({
      status: second.status,
      hasRefreshToken,
      alreadyRetried: true,
      canSetCookies: true,
    });
    if (after === 'use-response') return second;
    return act(after, opts.from);
  };

  return createApiClient({ fetch: authFetch });
}

/** Client for a page that may render signed-out. Returns null when there's no session. */
export async function maybeAuthedApi() {
  const session = await getSession();
  if (!session) return null;
  return createApiClient({
    accessToken: session.accessToken,
    fetch: forwardingFetch(await visitorIp()),
  });
}
