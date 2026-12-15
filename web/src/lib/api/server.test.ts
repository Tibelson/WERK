import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * `authedApi` wiring: a 401 refreshes once (shared by concurrent calls),
 * stores the rotated pair and retries; a page render redirects through
 * `/auth/refresh` instead; a refused refresh signs out.
 */


const jar = new Map<string, string>();
let writable = true;
const setSession = vi.fn(async (t: { access_token: string; refresh_token: string }) => {
  jar.set('werk_at', t.access_token);
  jar.set('werk_rt', t.refresh_token);
});
const clearSession = vi.fn(async () => {
  jar.delete('werk_at');
  jar.delete('werk_rt');
});

vi.mock('@/lib/auth/session', () => ({
  getSession: async () => (jar.get('werk_at') ? { accessToken: jar.get('werk_at') } : null),
  getRefreshToken: async () => jar.get('werk_rt') ?? null,
  canWriteCookies: async () => writable,
  setSession,
  clearSession,
}));

class Redirect extends Error {
  constructor(public url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}
let incoming = new Headers();
vi.mock('next/headers', () => ({ headers: async () => incoming }));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));

const { authedApi } = await import('./server');

type Call = { url: string; auth: string | null; body?: string; xff?: string | null; cookie?: string | null };
let calls: Call[];

function api401Until(validToken: string) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url).pathname;
    const body = req.method === 'GET' ? undefined : await req.text();
    calls.push({
      url,
      auth: req.headers.get('authorization'),
      body,
      xff: req.headers.get('x-forwarded-for'),
      cookie: req.headers.get('cookie'),
    });
    if (url === '/v1/auth/token/refresh') {
      const rt = JSON.parse(body ?? '{}').refresh_token;
      if (rt !== 'r1') return new Response('{}', { status: 401 });
      return Response.json({ access_token: validToken, refresh_token: 'r2', expires_in: 900 });
    }
    if (req.headers.get('authorization') !== `Bearer ${validToken}`) {
      return Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 });
    }
    return Response.json({ id: 'u', phone: '+233241234567', role: 'poster', verification_tier: 'phone' });
  });
}

beforeEach(() => {
  jar.clear();
  calls = [];
  writable = true;
  incoming = new Headers();
  setSession.mockClear();
  clearSession.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('authedApi refresh', () => {
  it('passes a good token straight through', async () => {
    jar.set('werk_at', 'a1');
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a1'));
    const api = await authedApi();
    const { data } = await api.GET('/v1/me');
    expect(data?.id).toBe('u');
    expect(calls.map((c) => c.url)).toEqual(['/v1/me']);
    expect(setSession).not.toHaveBeenCalled();
  });

  it('in a server action: refreshes once on 401, stores the pair, retries the call with its body', async () => {
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi();
    const { data } = await api.PATCH('/v1/me', { body: { name: 'Mensah' } });
    expect(data?.id).toBe('u');
    expect(calls.map((c) => c.url)).toEqual(['/v1/me', '/v1/auth/token/refresh', '/v1/me']);
    expect(calls[2]).toMatchObject({ auth: 'Bearer a2', body: JSON.stringify({ name: 'Mensah' }) });
    expect(setSession).toHaveBeenCalledWith({
      access_token: 'a2',
      refresh_token: 'r2',
      expires_in: 900,
    });
  });

  it('shares one refresh between concurrent 401s (refresh tokens are single-use)', async () => {
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi();
    const [a, b] = await Promise.all([api.GET('/v1/me'), api.GET('/v1/me')]);
    expect(a.data?.id).toBe('u');
    expect(b.data?.id).toBe('u');
    expect(calls.filter((c) => c.url === '/v1/auth/token/refresh')).toHaveLength(1);
  });

  it('refreshes before the first call when the access cookie has expired', async () => {
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi();
    await api.GET('/v1/me');
    expect(calls.map((c) => c.url)).toEqual(['/v1/auth/token/refresh', '/v1/me']);
  });

  it('while rendering a page: redirects through /auth/refresh and does not spend the token', async () => {
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi({ from: '/jobs/j1' });
    await expect(api.GET('/v1/me')).rejects.toMatchObject({
      url: '/auth/refresh?next=%2Fjobs%2Fj1',
    });
    expect(calls.some((c) => c.url === '/v1/auth/token/refresh')).toBe(false);
  });

  it('a page with no access cookie goes straight to /auth/refresh', async () => {
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    await expect(authedApi({ from: '/profile' })).rejects.toMatchObject({
      url: '/auth/refresh?next=%2Fprofile',
    });
    expect(calls).toHaveLength(0);
  });

  it('a refused refresh clears both cookies and signs in', async () => {
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'revoked');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi();
    await expect(api.GET('/v1/me')).rejects.toMatchObject({ url: '/signin' });
    expect(clearSession).toHaveBeenCalled();
    expect(jar.size).toBe(0);
  });

  it('a 401 after the retry signs in instead of looping', async () => {
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'r1');
    // Refresh succeeds with a2, but the API only accepts a3.
    const fetch = api401Until('a3');
    fetch.mockImplementationOnce(async () =>
      Response.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 }),
    );
    fetch.mockImplementationOnce(async () =>
      Response.json({ access_token: 'a2', refresh_token: 'r2', expires_in: 900 }),
    );
    vi.stubGlobal('fetch', fetch);
    const api = await authedApi();
    await expect(api.GET('/v1/me')).rejects.toMatchObject({ url: '/signin' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("forwards the visitor's IP on API and refresh calls, and no other incoming header", async () => {
    incoming = new Headers({
      'x-forwarded-for': '41.66.10.2, 10.0.0.1',
      cookie: 'werk_at=secret',
      'user-agent': 'Phone',
    });
    jar.set('werk_at', 'expired');
    jar.set('werk_rt', 'r1');
    vi.stubGlobal('fetch', api401Until('a2'));
    const api = await authedApi();
    await api.GET('/v1/me');
    expect(calls).toHaveLength(3);
    for (const c of calls) {
      expect(c.xff).toBe('41.66.10.2');
      expect(c.cookie).toBeNull();
    }
  });

  it('with no cookies at all, signs in without calling the API', async () => {
    vi.stubGlobal('fetch', api401Until('a2'));
    await expect(authedApi()).rejects.toMatchObject({ url: '/signin' });
    expect(calls).toHaveLength(0);
  });
});
