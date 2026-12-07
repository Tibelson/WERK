import { test, expect, type Page } from '@playwright/test';

/**
 * The admin queues against the prism mock: an ID decision and a report
 * resolution. Like the poster flow, this proves the client speaks the
 * contract; the mock does not persist, so assertions are on what the UI shows
 * after the server action got the mock's answer.
 *
 * The real-backend version (with SQL-promoted admin) is admin-live.spec.ts.
 */

async function signInAsAdmin(page: Page) {
  // The mock does not check roles; the real backend does (admin-live.spec.ts).
  await page
    .context()
    .addCookies([{ name: 'werk_at', value: 'e2e-admin-token', domain: '127.0.0.1', path: '/' }]);
}

test.describe('admin flow', () => {
  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
    // The mock's signed URL points at example.com. Serve a tiny image instead
    // so the test never leaves the machine.
    await page.route('http://example.com/**', (route) =>
      route.fulfill({
        contentType: 'image/gif',
        body: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'),
      }),
    );
  });

  test('ID queue: the photo loads only on click, then approve records a decision', async ({
    page,
  }) => {
    await page.goto('/admin/verifications');
    await expect(
      page.getByRole('heading', { level: 1, name: 'ID verification queue' }),
    ).toBeVisible();
    await expect(page.getByText('Pending', { exact: true }).first()).toBeVisible();

    // Privacy rule: no ID image is in the page until a reviewer asks for it.
    await expect(page.locator('main img')).toHaveCount(0);

    await page.getByRole('button', { name: 'View ID photo' }).first().click();
    const img = page.getByRole('img', { name: /submitted ghana card for review/i });
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('src', /^http:\/\/example\.com/);
    await expect(page.getByText(/expires shortly and is not cached/i)).toBeVisible();

    await page.getByRole('button', { name: 'Approve' }).first().click();

    await expect(page.getByRole('status').filter({ hasText: 'Approved' })).toBeVisible();
    // Once decided, the decision buttons are gone, so it cannot be decided twice.
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });

  test('ID queue: a rejection needs a reason the person can act on', async ({ page }) => {
    await page.goto('/admin/verifications');

    const reject = page.getByRole('button', { name: 'Reject…' }).first();
    await reject.click();
    await expect(reject).toHaveAttribute('aria-expanded', 'true');

    const reason = page.getByLabel('Why is this being rejected?');
    await expect(reason).toBeVisible();
    // Too short for the server action: the error is shown, nothing is recorded.
    await reason.fill('no');
    await page.getByRole('button', { name: 'Confirm rejection' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /give a reason/i })).toBeVisible();

    await reason.fill('Photo is too blurry to read the card number');
    await page.getByRole('button', { name: 'Confirm rejection' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Rejected.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm rejection' })).toHaveCount(0);
  });

  test('report queue: resolve records what was decided and unblocks the agreement', async ({
    page,
  }) => {
    await page.goto('/admin/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
    await expect(page.getByText('Worker did not show up').first()).toBeVisible();

    const box = page.getByLabel('What was decided?').first();
    await box.fill('Too short');
    await page.getByRole('button', { name: 'Resolve report' }).first().click();
    await expect(
      page.getByRole('alert').filter({ hasText: /write what was decided/i }),
    ).toBeVisible();

    await box.fill('Called both sides; the worker arrived late but did the shift. Closed.');
    // The API call is made by the server action, so it is not visible to the
    // browser; the contract-valid answer from the mock is what renders below.
    await page.getByRole('button', { name: 'Resolve report' }).first().click();
    await expect(
      page.getByRole('status').filter({ hasText: /completion is unblocked/i }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resolve report' })).toHaveCount(0);
  });

  test('queues page with Load more, and announce when there is nothing new', async ({ page }) => {
    await page.goto('/admin/reports');
    // The mock always returns a next_cursor and the same row, so the second
    // page adds nothing — which must end the list, not loop.
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(page.getByText('No more reports.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
  });

  test('an unknown status tab falls back to the default instead of erroring', async ({ page }) => {
    await page.goto('/admin/verifications?status=bogus');
    await expect(page.getByRole('link', { name: 'Pending' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
