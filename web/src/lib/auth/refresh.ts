/**
 * Token refresh: the decisions, kept free of Next.js so they can be unit-tested.
 *
 * The access token lives 15 minutes; the refresh token rotates on every use
 * (`POST /v1/auth/token/refresh`, openapi.yaml). Two Next.js facts shape this:
 *
 * - Cookies can only be written in a server action or a route handler, never
 *   while a server component renders. A page render that finds an expired token
 *   therefore cannot refresh in place: it redirects through `/auth/refresh`,
 *   which refreshes, sets the cookies and sends the poster back.
 * - Refresh tokens are single-use. Two calls in one request that both see a 401
 *   must share one refresh, or the second presents a token the first already
 *   spent and signs the poster out. Hence `singleFlight`.
 */

import type { components } from '@/lib/api/schema';

export type TokenPair = components['schemas']['TokenPair'];

export type UnauthorizedDecision =
  /** Not a 401: hand the response back unchanged. */
  | 'use-response'
  /** Refresh now, store the new pair, retry the call once. */
  | 'refresh-and-retry'
  /** Rendering a page: cookies are read-only, go through `/auth/refresh`. */
  | 'redirect-to-refresh'
  /** Nothing left to try: clear the session and sign in again. */
  | 'sign-in';

export function decideOnUnauthorized(ctx: {
  status: number;
  hasRefreshToken: boolean;
  /** This call was already retried after a refresh. */
  alreadyRetried: boolean;
  canSetCookies: boolean;
}): UnauthorizedDecision {
  if (ctx.status !== 401) return 'use-response';
  // A fresh token was still refused: refreshing again would loop.
  if (ctx.alreadyRetried) return 'sign-in';
  if (!ctx.hasRefreshToken) return 'sign-in';
  return ctx.canSetCookies ? 'refresh-and-retry' : 'redirect-to-refresh';
}

/**
 * Where `/auth/refresh` may send the poster afterwards. Only same-site paths:
 * an open redirect here would turn a WERK link into a phishing hop.
 */
export function safeNext(next: string | null | undefined, fallback = '/jobs'): string {
  if (!next || next.length > 512) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  // Never bounce back into the refresh route itself.
  if (next === '/auth' || next.startsWith('/auth/')) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

export function refreshUrl(from: string): string {
  return `/auth/refresh?next=${encodeURIComponent(safeNext(from))}`;
}

/** Run `fn` at most once at a time; callers that arrive meanwhile share its result. */
export function singleFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inflight: Promise<T> | null = null;
  return () => {
    inflight ??= fn().finally(() => {
      inflight = null;
    });
    return inflight;
  };
}

export type RefreshResult =
  | { kind: 'ok'; pair: TokenPair }
  /** The server refused the refresh token: the session is over. */
  | { kind: 'rejected' }
  /** Network or server trouble: keep the session, the token may still be good. */
  | { kind: 'unavailable' };

/**
 * Call the refresh endpoint. Never logs the tokens. Typed against the contract
 * through `TokenPair`; the fetch is injected so tests need no network.
 */
export async function requestRefresh(
  refreshToken: string,
  opts: {
    baseUrl: string;
    fetch?: typeof fetch;
    /** The visitor's IP, forwarded for the API's per-client limits. */
    clientIp?: string | null;
  },
): Promise<RefreshResult> {
  const doFetch = opts.fetch ?? fetch;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.clientIp) headers['X-Forwarded-For'] = opts.clientIp;
  let res: Response;
  try {
    res = await doFetch(`${opts.baseUrl}/v1/auth/token/refresh`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: 'no-store',
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) return { kind: 'rejected' };
  if (!res.ok) return { kind: 'unavailable' };
  const body = (await res.json().catch(() => null)) as Partial<TokenPair> | null;
  if (
    !body ||
    typeof body.access_token !== 'string' ||
    typeof body.refresh_token !== 'string' ||
    typeof body.expires_in !== 'number'
  ) {
    return { kind: 'unavailable' };
  }
  return {
    kind: 'ok',
    pair: {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_in: body.expires_in,
    },
  };
}
