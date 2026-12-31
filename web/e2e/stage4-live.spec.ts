import { test, expect } from '@playwright/test';

/**
 * Stage 4: the dev server on :3000, pointed at the real backend on :3001.
 *
 * Skipped unless both are actually up, so it never fails a CI run that only
 * has the mock. Start them with `npm run be:dev` and `npm run web:dev`.
 */
const APP = 'http://127.0.0.1:3000';
const BACKEND = 'http://127.0.0.1:3001';

async function stackIsUp(): Promise<boolean> {
  try {
    const [api, web] = await Promise.all([fetch(`${BACKEND}/health`), fetch(`${APP}/signin`)]);
    return api.ok && web.ok;
  } catch {
    return false;
  }
}

test('full poster journey against the real backend', async ({ page }) => {
  test.skip(!(await stackIsUp()), 'needs the backend on :3001 and the web dev server on :3000');

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // A unique number per run, since the real backend persists users.
  const suffix = String(Date.now() % 10000000).padStart(7, "0");
  const phone = `024${suffix}`;  // 0 + 9 digits

  await page.goto(`${APP}/signin`);
  await page.getByLabel('Phone number').fill(phone);
  await page.getByRole('button', { name: /send me a code/i }).click();
  await page.waitForURL(/\/signin\/code/);

  // The sandbox code is surfaced in development, so sign-in is completable.
  const banner = page.getByText(/development mode/i);
  await expect(banner).toBeVisible();
  const code = (await page.locator('.font-mono.font-bold').innerText()).trim();
  console.log('  dev code shown   :', code);
  expect(code).toMatch(/^[0-9]{6}$/);

  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL(/\/jobs/);
  console.log('  signed in, landed:', new URL(page.url()).pathname);

  // Empty state first — the real backend has no jobs for this new poster.
  await expect(page.getByRole('heading', { level: 1, name: 'My jobs' })).toBeVisible();
  console.log('  initial state    :', (await page.locator('main').innerText()).split('\n')[2] ?? '');

  // Post a real job through the UI.
  await page.goto(`${APP}/jobs/new`);
  await page.getByLabel('Job title').fill('Weekend waiter');
  await page.getByLabel('Kind of work').selectOption('hospitality');
  await page.getByLabel('Area').fill('Adum');
  await page.getByLabel('Landmark (optional)').fill('Behind Adum post office');
  const when = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16);
  await page.getByLabel('Starts').fill(when);
  await page.getByLabel('Pay (GHS)').fill('80.50');
  await page.getByLabel('Paid').selectOption('shift');
  await page.getByLabel('Workers needed').fill('3');
  await page.getByRole('button', { name: /post this job/i }).click();

  await page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/, { timeout: 15000 });
  console.log('  job created, url :', new URL(page.url()).pathname);

  // The real backend stored integer pesewas and generated a short code.
  await expect(page.getByRole('heading', { level: 1, name: 'Weekend waiter' })).toBeVisible();
  await expect(page.getByText('GHS 80.50 / shift')).toBeVisible();
  const shortCode = await page.locator('.font-mono').first().innerText();
  console.log('  short code       :', shortCode.trim());
  expect(shortCode.trim()).toMatch(/^J[0-9]{4}$/);
  await expect(page.getByText('3 of 3 left').filter({ visible: true })).toBeVisible();

  // And it now appears in the list, served by the real backend.
  await page.goto(`${APP}/jobs`);
  // Both the table and the phone-card view are in the DOM; CSS picks one. So
  // filter to what is actually visible rather than assuming a viewport —
  // otherwise this assertion passes on desktop and fails on a phone.
  await expect(page.getByText('Weekend waiter').filter({ visible: true })).toBeVisible();
  await expect(page.getByText('GHS 80.50 / shift').filter({ visible: true })).toBeVisible();
  console.log('  list shows it    : yes');

  expect(errors).toEqual([]);
});
