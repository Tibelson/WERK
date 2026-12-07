import { test, expect, type Page } from '@playwright/test';
import {
  APP,
  API,
  call,
  makeJpeg,
  phone,
  promoteToAdmin,
  signUp,
  stackIsUp,
  submitId,
} from './live-helpers';

/**
 * Poster profile and real server-side pagination, against the real backend.
 * Needs a backend with `PATCH /v1/me` and cursor pagination (Stage 3).
 * Same setup as admin-live.spec.ts.
 */

/** Plant the session cookie the OTP flow would set, for an API-made user. */
async function useSession(page: Page, token: string) {
  await page
    .context()
    .addCookies([{ name: 'werk_at', value: token, domain: new URL(APP).hostname, path: '/' }]);
}

test.beforeEach(async () => {
  test.skip(!(await stackIsUp()), `needs the backend on ${API} and the web app on ${APP}`);
});

test('poster edits their profile and the backend keeps it', async ({ page }) => {
  const poster = await signUp(phone('020'), 'poster');
  await useSession(page, poster.token);

  await page.goto(`${APP}/profile`);
  await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  await page.getByLabel('Name or business name').fill('Mensah Catering (e2e)');
  await page.getByLabel('Area').fill('Adum');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

  const me = await call<{ name?: string; area?: string }>('GET', '/v1/me', { token: poster.token });
  expect(me).toMatchObject({ name: 'Mensah Catering (e2e)', area: 'Adum' });

  // Saving again without changes sends nothing (the contract needs one field).
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: /no changes/i })).toBeVisible();
});

test('admin pages through more than 20 approved IDs with Load more', async ({ page }) => {
  test.setTimeout(120_000);
  const adminLocal = phone('054');
  const admin = await signUp(adminLocal, 'poster');
  expect(promoteToAdmin(adminLocal)).toContain('admin');

  // Make sure the Approved tab has more than one page (20). Each filler is a
  // throwaway worker whose ID is approved through the admin API.
  const countApproved = async () => {
    let n = 0;
    let cursor: string | null | undefined;
    do {
      const q: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
      const page = await call<{ items: unknown[]; next_cursor?: string | null }>(
        'GET',
        `/v1/admin/verifications?status=approved${q}`,
        { token: admin.token },
      );
      n += page.items.length;
      cursor = page.next_cursor;
    } while (cursor);
    return n;
  };
  const jpeg = await makeJpeg(page);
  for (let have = await countApproved(); have < 22; have++) {
    const w = await signUp(phone('024'), 'worker');
    const v = await submitId(w.token, jpeg, 'voter');
    await call('POST', `/v1/admin/verifications/${v.id}/decision`, {
      token: admin.token,
      body: { decision: 'approve' },
    });
  }
  const total = await countApproved();

  await useSession(page, admin.token);
  await page.goto(`${APP}/admin/verifications?status=approved`);
  await page.waitForLoadState('networkidle');

  const rows = page.locator('main ul > li');
  await expect(rows).toHaveCount(20); // one server page, server-rendered
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(rows).toHaveCount(Math.min(total, 40));
  await expect(page.getByText(/more submissions loaded/)).toBeVisible();
  if (total <= 40) {
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  }
});

test('admin opens a submitted ID photo through the short-lived signed URL', async ({ page }) => {
  const adminLocal = phone('054');
  const admin = await signUp(adminLocal, 'poster');
  expect(promoteToAdmin(adminLocal)).toContain('admin');
  const worker = await signUp(phone('024'), 'worker');

  const verification = await submitId(worker.token, await makeJpeg(page));
  expect(verification.has_image).toBe(true);

  await useSession(page, admin.token);
  await page.goto(`${APP}/admin/verifications`);
  await page.waitForLoadState('networkidle');

  const row = page.getByRole('listitem').filter({ hasText: worker.id.slice(0, 8) });
  // If more than a page is pending, the new submission may be further down.
  while (!(await row.isVisible())) {
    await page.getByRole('button', { name: 'Load more' }).click();
    await page.waitForLoadState('networkidle');
  }
  await expect(row.locator('img')).toHaveCount(0); // nothing loads until asked

  const imageResponse = page.waitForResponse((r) => r.url().includes('/v1/files/'));
  await row.getByRole('button', { name: 'View ID photo' }).click();
  const img = row.getByRole('img', { name: /submitted ghana card for review/i });
  await expect(img).toBeVisible();
  const served = await imageResponse;
  expect(served.status()).toBe(200);
  expect(served.headers()['cache-control']).toContain('no-store');
  // The bytes decoded as an image, not a broken-image icon.
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  // Leave the shared queue as we found it.
  await call('POST', `/v1/admin/verifications/${verification.id}/decision`, {
    token: admin.token,
    body: { decision: 'reject', reason: 'Test submission from web e2e' },
  });
});
