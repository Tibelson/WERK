import { describe, it, expect, vi } from 'vitest';
import {
  decideOnUnauthorized,
  refreshUrl,
  requestRefresh,
  safeNext,
  singleFlight,
} from './refresh';

const base = { hasRefreshToken: true, alreadyRetried: false, canSetCookies: true };

describe('decideOnUnauthorized', () => {
  it('leaves any non-401 response alone', () => {
    for (const status of [200, 204, 400, 403, 404, 409, 500]) {
      expect(decideOnUnauthorized({ ...base, status })).toBe('use-response');
    }
  });

  it('refreshes in place where cookies can be written (server action)', () => {
    expect(decideOnUnauthorized({ ...base, status: 401 })).toBe('refresh-and-retry');
  });

  it('goes through /auth/refresh while a page renders', () => {
    expect(decideOnUnauthorized({ ...base, status: 401, canSetCookies: false })).toBe(
      'redirect-to-refresh',
    );
  });

  it('signs in when there is no refresh token', () => {
    expect(decideOnUnauthorized({ ...base, status: 401, hasRefreshToken: false })).toBe('sign-in');
  });

  it('refreshes at most once: a 401 after the retry signs in', () => {
    expect(decideOnUnauthorized({ ...base, status: 401, alreadyRetried: true })).toBe('sign-in');
  });
});

describe('safeNext', () => {
  it('keeps same-site paths, with their query', () => {
    expect(safeNext('/profile')).toBe('/profile');
    expect(safeNext('/admin/reports?status=open')).toBe('/admin/reports?status=open');
  });

  it.each([
    null,
    '',
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/auth/refresh?next=/jobs',
    '/jobs\nSet-Cookie: x',
  ])('falls back to /jobs for %j', (bad) => {
    expect(safeNext(bad)).toBe('/jobs');
  });

  it('builds an encoded refresh URL', () => {
    expect(refreshUrl('/jobs/abc')).toBe('/auth/refresh?next=%2Fjobs%2Fabc');
    expect(refreshUrl('https://evil.example')).toBe('/auth/refresh?next=%2Fjobs');
  });
});

describe('singleFlight', () => {
  it('shares one call between concurrent callers', async () => {
    let resolve!: (v: string) => void;
    const fn = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const once = singleFlight(fn);
    const a = once();
    const b = once();
    resolve('token');
    expect(await a).toBe('token');
    expect(await b).toBe('token');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('requestRefresh', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('posts the refresh token and returns the rotated pair', async () => {
    const fetch = vi.fn(async () =>
      json(200, { access_token: 'a2', refresh_token: 'r2', expires_in: 900 }),
    );
    const res = await requestRefresh('r1', { baseUrl: 'http://api', fetch });
    expect(res).toEqual({
      kind: 'ok',
      pair: { access_token: 'a2', refresh_token: 'r2', expires_in: 900 },
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api/v1/auth/token/refresh');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ refresh_token: 'r1' });
  });

  it('treats a 401 as the end of the session', async () => {
    const fetch = vi.fn(async () => json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }));
    expect(await requestRefresh('r1', { baseUrl: 'http://api', fetch })).toEqual({
      kind: 'rejected',
    });
  });

  it('does not sign out over a network failure or a 5xx', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await requestRefresh('r1', { baseUrl: 'http://api', fetch: down })).toEqual({
      kind: 'unavailable',
    });
    const broken = vi.fn(async () => json(502, {}));
    expect(await requestRefresh('r1', { baseUrl: 'http://api', fetch: broken })).toEqual({
      kind: 'unavailable',
    });
  });
});
