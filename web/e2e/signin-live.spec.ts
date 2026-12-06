import { test, expect } from '@playwright/test';

/**
 * The real OTP sign-in, driven through the browser.
 *
 * The poster-flow suite plants the session cookie to get to the pages under
 * test; this one proves the flow that sets it actually works — phone →
 * masked confirmation → code → dashboard.
 */
test('signing in with phone and code reaches the dashboard', async ({ page }) => {
  await page.goto('/signin');

  await page.getByLabel('Phone number').fill('024 123 4567');
  await page.getByRole('button', { name: /send me a code/i }).click();
  await page.waitForURL(/\/signin\/code/);

  // The number is shown masked, and never appears in the URL.
  await expect(page.getByText('+23324****567')).toBeVisible();
  expect(page.url()).not.toContain('241234567');

  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL(/\/jobs/);

  await expect(page.getByRole('heading', { level: 1, name: 'My jobs' })).toBeVisible();

  // Both tokens land in httpOnly cookies, never in localStorage.
  const cookies = await page.context().cookies();
  const names = cookies.map((c) => c.name);
  expect(names).toContain('werk_at');
  expect(names).toContain('werk_rt');
  expect(cookies.find((c) => c.name === 'werk_at')?.httpOnly).toBe(true);

  const stored = await page.evaluate(() => JSON.stringify(window.localStorage));
  expect(stored).toBe('{}');
});
