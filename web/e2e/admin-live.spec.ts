import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

/**
 * The admin queues end to end against the real backend and PostgreSQL.
 *
 * The backend never lets anyone self-assign `admin`, so the test signs up a
 * normal user and promotes it with SQL — the same thing an operator does by
 * hand. A worker submits an ID; a poster and that worker make an agreement and
 * the worker reports a problem; then the admin approves the ID and resolves the
 * report through the web UI, and the effect is checked through the API.
 *
 * Skipped unless the stack is up:
 *   npm run be:dev                                    # backend on :3001
 *   NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:3001 npx next dev -p 3000   # web
 * Override with LIVE_APP_URL / LIVE_API_URL. Postgres is reached through the
 * `werk-postgres` container from infra/docker-compose.yml.
 */
const APP = process.env.LIVE_APP_URL ?? 'http://localhost:3000';
const API = process.env.LIVE_API_URL ?? 'http://127.0.0.1:3001';

async function stackIsUp(): Promise<boolean> {
  try {
    const [api, web] = await Promise.all([fetch(`${API}/health`), fetch(`${APP}/signin`)]);
    return api.ok && web.ok;
  } catch {
    return false;
  }
}

function sql(statement: string) {
  return execFileSync(
    'docker',
    ['exec', 'werk-postgres', 'psql', '-U', 'werk', '-d', 'werk', '-tAc', statement],
    { encoding: 'utf8' },
  ).trim();
}

/** A unique Ghana mobile number per run and role (the backend persists users). */
function phone(prefix: string): string {
  const n = String(Date.now() % 10_000_000).padStart(7, '0');
  return `${prefix}${n}`; // e.g. 024 + 7 digits = 10-digit local number
}

function toE164(local: string): string {
  return `+233${local.slice(1)}`;
}

async function call<T>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; key?: boolean } = {},
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.key ? { 'idempotency-key': randomUUID() } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

async function signUp(local: string, role: 'worker' | 'poster') {
  const e164 = toE164(local);
  const req = await call<{ dev_code?: string }>('POST', '/v1/auth/otp/request', {
    body: { phone: e164 },
  });
  if (!req.dev_code) throw new Error('backend did not return dev_code; is it in development?');
  const tokens = await call<{ access_token: string; user: { id: string } }>(
    'POST',
    '/v1/auth/otp/verify',
    { body: { phone: e164, code: req.dev_code, role } },
  );
  return { token: tokens.access_token, id: tokens.user.id };
}

test('admin approves an ID and resolves a report against the real backend', async ({ page }) => {
  test.skip(!(await stackIsUp()), `needs the backend on ${API} and the web app on ${APP}`);
  test.setTimeout(90_000);

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // ── Arrange through the API: a worker with a pending ID, and a report. ──
  const worker = await signUp(phone('024'), 'worker');
  const poster = await signUp(phone('020'), 'poster');

  const verification = await call<{ id: string; status: string }>('POST', '/v1/verifications', {
    token: worker.token,
    body: { id_type: 'ghana_card', id_number: 'GHA-000000000-0', consent: true },
  });
  expect(verification.status).toBe('pending');

  const job = await call<{ id: string }>('POST', '/v1/jobs', {
    token: poster.token,
    body: {
      title: 'Admin e2e shift',
      category: 'hospitality',
      area: 'Adum',
      starts_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      pay_amount_pesewas: 8000,
      pay_unit: 'shift',
      slots: 1,
    },
  });
  const application = await call<{ id: string }>('POST', `/v1/jobs/${job.id}/applications`, {
    token: worker.token,
    key: true,
    body: { channel: 'android' },
  });
  const agreement = await call<{ id: string }>(
    'POST',
    `/v1/applications/${application.id}/accept`,
    { token: poster.token, key: true },
  );
  await call('POST', `/v1/agreements/${agreement.id}/reports`, {
    token: worker.token,
    key: true,
    body: { type: 'no_show', details: 'Poster was not at the address. (admin e2e)' },
  });

  // ── The admin: a normal sign-up, promoted with SQL. ──
  const adminLocal = phone('054');
  await signUp(adminLocal, 'poster');
  expect(
    sql(`UPDATE users SET role = 'admin' WHERE phone = '${toE164(adminLocal)}' RETURNING role`),
  ).toContain('admin');

  // Sign in through the web UI; an admin lands on the queue, not on "My jobs".
  await page.goto(`${APP}/signin`);
  await page.getByLabel('Phone number').fill(adminLocal);
  await page.getByRole('button', { name: /send me a code/i }).click();
  await page.waitForURL(/\/signin\/code/);
  const code = (await page.locator('.font-mono.font-bold').innerText()).trim();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByRole('button', { name: /^sign in$/i }).click();
  await page.waitForURL(/\/admin\/verifications/);
  // Let React hydrate before acting: a click on an unhydrated form posts it
  // natively, which works but re-renders the queue without the outcome line.
  // (Under `next dev`, use localhost: dev assets are refused to 127.0.0.1, so
  // the page never hydrates there.)
  await page.waitForLoadState('networkidle');

  // ── ID decision ──
  const vRow = page.getByRole('listitem').filter({ hasText: worker.id.slice(0, 8) });
  await expect(vRow).toBeVisible();
  // The backend stores no image for a JSON submission, so the row says so
  // rather than offering a button that cannot work.
  await expect(vRow.getByText('No photo')).toBeVisible();
  await vRow.getByRole('button', { name: 'Approve' }).click();
  await expect(vRow.getByRole('status')).toHaveText(/approved/i);
  await expect(vRow.getByText('Approved', { exact: true }).first()).toBeVisible();

  const me = await call<{ verification_tier: string }>('GET', '/v1/me', { token: worker.token });
  expect(me.verification_tier).toBe('id_verified');
  expect(sql(`SELECT count(*) FROM audit_log WHERE target_id = '${verification.id}'`)).not.toBe(
    '0',
  );

  // ── Report resolution ──
  await page.getByRole('link', { name: 'Reports' }).click();
  await page.waitForURL(/\/admin\/reports/);
  await page.waitForLoadState('networkidle');
  const rRow = page.getByRole('listitem').filter({ hasText: agreement.id.slice(0, 8) });
  await expect(rRow).toBeVisible();
  await rRow
    .getByLabel('What was decided?')
    .fill('Called both sides; the poster moved the start time. No fault found.');
  await rRow.getByRole('button', { name: 'Resolve report' }).click();
  await expect(rRow.getByRole('status')).toHaveText(/completion is unblocked/i);
  await expect(rRow.getByText('Resolved', { exact: true }).first()).toBeVisible();

  const after = await call<{ completion?: { has_open_report: boolean } }>(
    'GET',
    `/v1/agreements/${agreement.id}`,
    { token: poster.token },
  );
  expect(after.completion?.has_open_report).toBe(false);

  expect(errors).toEqual([]);
});
