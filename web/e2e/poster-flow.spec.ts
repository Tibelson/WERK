import { test, expect, type Page } from '@playwright/test';

/**
 * The Stage 2 target flow: post a job → accept an applicant → mark paid.
 *
 * Runs against the prism mock, so it verifies the client speaks the real
 * contract. It does not assert on persisted state — the mock does not persist —
 * so each step asserts on the request the client made and the UI it rendered.
 */

const MOCK_UUID = '11111111-2222-3333-4444-555555555555';

/** Sign in by planting the session cookie the OTP flow would set. */
async function signIn(page: Page) {
  await page.context().addCookies([
    { name: 'werk_at', value: 'e2e-token', domain: '127.0.0.1', path: '/' },
  ]);
}

test.describe('poster flow', () => {
  test('signed-out visitor is sent to sign-in, not shown an error', async ({ page }) => {
    await page.goto('/jobs');
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByLabel('Phone number')).toBeVisible();
  });

  test('sign-in rejects a non-Ghana number inline, on the field', async ({ page }) => {
    await page.goto('/signin');
    await page.getByLabel('Phone number').fill('12345');
    await page.getByRole('button', { name: /send me a code/i }).click();

    // #phone-error specifically: Next's route announcer is also role="alert".
    const error = page.locator('#phone-error');
    await expect(error).toContainText(/Ghana phone number/i);
    // The error must be associated with the field, not just coloured red.
    await expect(page.getByLabel('Phone number')).toHaveAttribute('aria-invalid', 'true');
  });

  test('job list shows pay, location and remaining slots', async ({ page }) => {
    await signIn(page);
    await page.goto('/jobs');

    await expect(page.getByRole('heading', { name: 'My jobs', level: 1 })).toBeVisible();
    // A table row on desktop, a card on a phone: CSS shows one, so take the
    // visible one rather than assuming a viewport.
    const row = page
      .getByRole('row')
      .or(page.getByRole('listitem'))
      .filter({ hasText: 'Weekend waiter', visible: true })
      .first();
    await expect(row).toContainText('GHS 80.00 / shift');
    await expect(row).toContainText('Adum');
    await expect(row).toContainText('3 left');

    // Hard rule: no images in list rows.
    await expect(page.locator('main img')).toHaveCount(0);
  });

  test('post a job: client-side validation fires before any request', async ({ page }) => {
    await signIn(page);
    await page.goto('/jobs/new');

    // Submit empty — every required field should report itself.
    await page.getByRole('button', { name: /post this job/i }).click();

    await expect(page.getByText('Give the job a short title.')).toBeVisible();
    await expect(page.getByText('Choose the kind of work.')).toBeVisible();
    await expect(page.getByText('Enter the pay, e.g. 80 or 80.50.')).toBeVisible();
    await expect(page.getByText('Where is the work?')).toBeVisible();
  });

  test('post a job: rejects a pay value it cannot trust rather than guessing', async ({ page }) => {
    await signIn(page);
    await page.goto('/jobs/new');

    await page.getByLabel('Job title').fill('Weekend waiter');
    await page.getByLabel('Kind of work').selectOption('hospitality');
    await page.getByLabel('Area').fill('Adum');
    await page.getByLabel('Starts').fill('2026-12-12T08:00');
    await page.getByLabel('Pay (GHS)').fill('eighty');
    await page.getByRole('button', { name: /post this job/i }).click();

    await expect(page.getByText('Enter the pay, e.g. 80 or 80.50.')).toBeVisible();
  });

  // Named for what it actually proves. The cedis→pesewas conversion itself is
  // covered by src/lib/money.test.ts; asserting the outbound request body here
  // is not possible, because the POST happens inside a server action and never
  // passes through the browser.
  test('post a job: a complete, valid submission is accepted', async ({ page }) => {
    await signIn(page);
    await page.goto('/jobs/new');

    await page.getByLabel('Job title').fill('Weekend waiter');
    await page.getByLabel('Kind of work').selectOption('hospitality');
    await page.getByLabel('Area').fill('Adum');
    await page.getByLabel('Landmark (optional)').fill('Behind Adum post office');
    await page.getByLabel('Starts').fill('2026-12-12T08:00');
    await page.getByLabel('Pay (GHS)').fill('80.50');
    await page.getByLabel('Paid').selectOption('shift');
    await page.getByLabel('Workers needed').fill('3');
    await page.getByRole('button', { name: /post this job/i }).click();

    // Redirects to the created job's detail page.
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Applicants' })).toBeVisible();
  });

  test('applicants list shows what a poster needs and nothing sensitive', async ({ page }) => {
    await signIn(page);
    await page.goto(`/jobs/${MOCK_UUID}`);

    await expect(page.getByRole('heading', { name: 'Applicants', level: 2 })).toBeVisible();

    // Never the ID number or ID image on this screen (privacy-review).
    const html = await page.content();
    expect(html).not.toMatch(/id_number/i);
    expect(html).not.toMatch(/ghana_card/i);
  });

  test('accepting an applicant succeeds, which requires a valid Idempotency-Key', async ({ page }) => {
    await signIn(page);
    await page.goto(`/jobs/${MOCK_UUID}`);

    const accept = page.getByRole('button', { name: 'Accept' }).first();
    const hasApplicants = await accept.isVisible().catch(() => false);
    test.skip(!hasApplicants, 'mock returned no pending applicants for this run');

    // The API call happens inside a server action, so page.route() never sees
    // it. The assertion is therefore on the outcome: the contract makes
    // Idempotency-Key required and the mock returns 422 without it, so a
    // success message is only reachable if the client sent one.
    await accept.click();
    await expect(page.locator('li').filter({ hasText: /is confirmed/ }).first()).toBeVisible();
  });

  test('agreement shows frozen terms and records payment separately from completion', async ({
    page,
  }) => {
    await signIn(page);
    await page.goto(`/agreements/${MOCK_UUID}`);

    await expect(page.getByRole('heading', { name: 'Weekend waiter', level: 1 })).toBeVisible();
    // In the heading and again in the frozen terms.
    await expect(page.getByText('GHS 80.00 / shift')).toHaveCount(2);
    await expect(page.getByText(/frozen when you accepted/i)).toBeVisible();

    // "Done" and "paid" are deliberately two separate actions.
    await expect(page.getByRole('button', { name: /confirm job done/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /i have paid the worker/i })).toBeVisible();

    // WERK never moves money, and the UI says so.
    await expect(page.getByText(/does not hold or transfer money/i)).toBeVisible();
  });

  test('marking paid succeeds, which requires a valid key and declaration', async ({ page }) => {
    await signIn(page);
    await page.goto(`/agreements/${MOCK_UUID}`);

    // Server-action call again, so assert the outcome. Success implies both a
    // valid Idempotency-Key and an accepted `declaration`, since the mock
    // validates the header and the body against the contract.
    await page.getByRole('button', { name: /i have paid the worker/i }).click();
    await expect(page.getByText(/marked as paid/i)).toBeVisible();
  });

  test('profile: shows the account and saves an edited name', async ({ page }) => {
    await signIn(page);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
    await expect(page.getByText(/cannot be changed here/i)).toBeVisible();

    const name = page.getByLabel('Name or business name');
    await name.fill('Mensah Catering Services');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

    // Client and server validation agree: an empty name is refused on the field.
    await name.fill('');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('#name-error')).toContainText(/enter the name/i);
    await expect(name).toHaveAttribute('aria-invalid', 'true');
  });
});

test.describe('accessibility basics', () => {
  test('every page has one h1 and a working skip link', async ({ page }) => {
    await signIn(page);
    for (const path of ['/jobs', '/jobs/new', `/agreements/${MOCK_UUID}`]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Skip to content' })).toBeAttached();
    }
  });

  test('the page does not scroll sideways on a narrow phone', async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/jobs/new');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    // The jobs table scrolls inside its own container; the body must not.
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
