import { test, expect, type Page } from '@playwright/test';

/**
 * Token refresh, delete account and the light-offline PWA, against the prism
 * mock. The mock answers `POST /v1/auth/token/refresh` with its example pair
 * and `DELETE /v1/me` with 204; the 409 path is covered by unit tests
 * (profile/actions.test.ts), since a server action cannot ask prism for it.
 */

async function plant(page: Page, cookies: Record<string, string>) {
  await page.context().addCookies(
    Object.entries(cookies).map(([name, value]) => ({
      name,
      value,
      domain: '127.0.0.1',
      path: '/',
    })),
  );
}

async function cookieNames(page: Page) {
  return (await page.context().cookies()).map((c) => c.name);
}

test.describe('token refresh', () => {
  test('an expired access cookie is refreshed through /auth/refresh and the page loads', async ({
    page,
  }) => {
    // Only the refresh cookie: what the browser holds 15 minutes after sign-in.
    await plant(page, { werk_rt: 'e2e-refresh-token' });
    await page.goto('/profile');

    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: 'Your profile', level: 1 })).toBeVisible();
    const cookies = await page.context().cookies();
    const at = cookies.find((c) => c.name === 'werk_at');
    const rt = cookies.find((c) => c.name === 'werk_rt');
    expect(at?.httpOnly).toBe(true);
    expect(rt?.httpOnly).toBe(true);
    expect(at?.sameSite).toBe('Lax');
    // Rotated: no longer the token we planted.
    expect(rt?.value).not.toBe('e2e-refresh-token');
  });

  test('/auth/refresh will not redirect off-site', async ({ page }) => {
    await plant(page, { werk_rt: 'e2e-refresh-token' });
    await page.goto('/auth/refresh?next=//evil.example/x');
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/jobs$/);
  });

  test('with no cookies at all, a page sends the visitor to sign-in', async ({ page }) => {
    await page.goto('/profile');
    await expect(page).toHaveURL(/\/signin$/);
  });
});

test.describe('delete account', () => {
  test('profile → confirm page → delete → signed out with a notice', async ({ page }) => {
    await plant(page, { werk_at: 'e2e-token', werk_rt: 'e2e-refresh-token' });
    await page.goto('/profile');
    await page.getByRole('link', { name: 'Delete account' }).click();

    await expect(page).toHaveURL(/\/profile\/delete$/);
    await expect(page.getByRole('heading', { name: 'Delete your account', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Erased now' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Kept' })).toBeVisible();
    await expect(page.getByText(/Deleted user/).first()).toBeVisible();

    await page.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page).toHaveURL(/\/signin\?deleted=1$/);
    await expect(page.getByRole('status').filter({ hasText: /account has been deleted/i })).toBeVisible();
    const names = await cookieNames(page);
    expect(names).not.toContain('werk_at');
    expect(names).not.toContain('werk_rt');
  });

  test('the confirm step works without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await plant(page, { werk_at: 'e2e-token', werk_rt: 'e2e-refresh-token' });
    await page.goto('/profile/delete');
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page).toHaveURL(/\/signin\?deleted=1$/);
    await context.close();
  });
});

test.describe('job draft on this device', () => {
  test('saves as the poster types, comes back after a reload', async ({ page }) => {
    await plant(page, { werk_at: 'e2e-token' });
    await page.goto('/jobs/new');
    await page.getByLabel('Job title').fill('Weekend waiter');
    await page.getByLabel('Area').fill('Adum');
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Job title')).toHaveValue('Weekend waiter');
    await expect(page.getByLabel('Area')).toHaveValue('Adum');

    const stored = await page.evaluate(() => localStorage.getItem('werk.jobDraft.v1') ?? '');
    expect(stored).not.toMatch(/\+233|werk_at|token/);
  });

  test('is cleared after a successful post', async ({ page }) => {
    await plant(page, { werk_at: 'e2e-token' });
    await page.goto('/jobs/new');
    await page.getByLabel('Job title').fill('Weekend waiter');
    await page.getByLabel('Kind of work').selectOption({ index: 1 });
    await page.getByLabel('Area').fill('Adum');
    await page.getByLabel('Starts').fill('2030-06-01T09:00');
    await page.getByLabel('Pay (GHS)').fill('80');
    await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();

    await page.getByRole('button', { name: 'Post this job' }).click();
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}$/);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('werk.jobDraft.v1')))
      .toBeNull();
  });
});

test.describe('PWA', () => {
  test('serves a manifest with the WERK icons', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m).toMatchObject({
      name: 'WERK',
      short_name: 'WERK',
      start_url: '/jobs',
      display: 'standalone',
      theme_color: '#ffffff',
      background_color: '#ffffff',
    });
    for (const icon of m.icons) {
      const r = await request.get(icon.src);
      expect(r.ok()).toBe(true);
      expect((await r.body()).length).toBeLessThan(16 * 1024);
    }
    const sw = await request.get('/sw.js');
    expect(sw.headers()['cache-control']).toContain('no-store');
  });

  test('offline: a page navigation shows the offline page; nothing private is cached', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'service workers are exercised in Chromium');
    await plant(page, { werk_at: 'e2e-token' });
    await page.goto('/jobs');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Second load so the now-controlling worker sees the static files.
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
      .toBe(true);

    const cached: string[] = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) urls.push(new URL(req.url).pathname);
      }
      return urls;
    });
    expect(cached).toContain('/offline');
    expect(cached.some((u) => u.startsWith('/_next/static/'))).toBe(true);
    // Never page HTML, API data, files or admin.
    for (const u of cached) {
      expect(u === '/offline' || /^\/(_next\/static\/|icons\/|brand-mark|icon\.png|manifest)/.test(u)).toBe(
        true,
      );
    }

    await context.setOffline(true);
    await page.goto('/jobs/new').catch(() => undefined);
    await expect(page.getByRole('heading', { name: /You.re offline/ })).toBeVisible();
    await expect(page.getByText('Your draft is saved on this device.')).toBeVisible();
    await context.setOffline(false);
  });
});
