/**
 * The demo in docs/architecture.md §16, run through the API (demo-check skill).
 *
 *   DEMO_API=http://127.0.0.1:3020 DATABASE_URL=postgresql://werk:werk@localhost:5432/werk_demo \
 *     npx tsx scripts/demo/demo-check.ts
 *
 * Expects a backend on DEMO_API (with fake providers, USSD_CALLBACK_KEY at its
 * default) over a freshly migrated and seeded database. DATABASE_URL is only
 * read to check what has no API: the notification log and row counts. Prints
 * a table; exits 1 if any step fails. It does not fix anything.
 */
import pg from 'pg';

const API = process.env.DEMO_API ?? 'http://127.0.0.1:3001';
const USSD_KEY = process.env.USSD_CALLBACK_KEY ?? 'dev-ussd-key';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

type Row = { step: string; ok: boolean; detail: string; owner: string };
const results: Row[] = [];
const uuid = () => crypto.randomUUID();

async function call(method: string, path: string, opts: { token?: string; body?: unknown; key?: string } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.key ? { 'idempotency-key': opts.key } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* empty or plain text */
  }
  return { status: res.status, json, text };
}

async function signIn(phone: string, role: 'worker' | 'poster') {
  const otp = await call('POST', '/v1/auth/otp/request', { body: { phone } });
  const v = await call('POST', '/v1/auth/otp/verify', { body: { phone, code: otp.json.dev_code, role } });
  if (v.status !== 200) throw new Error(`sign-in ${phone}: ${v.status} ${v.text}`);
  return { id: v.json.user.id as string, token: v.json.access_token as string, phone };
}

async function ussd(phone: string, text: string, sessionId: string) {
  const body = new URLSearchParams({ sessionId, serviceCode: '*384*123#', phoneNumber: phone, text });
  const res = await fetch(`${API}/v1/ussd/callback?key=${USSD_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  return res.text();
}

/** Every prefix of the presses, as a handset sends them; returns the last screen. */
async function dial(phone: string, presses: string[]) {
  const sid = uuid();
  let screen = '';
  for (let i = 0; i <= presses.length; i += 1) screen = await ussd(phone, presses.slice(0, i).join('*'), sid);
  return screen;
}

function record(step: string, ok: boolean, detail: string, owner: string) {
  results.push({ step, ok, detail, owner });
}

async function main() {
  const poster = await signIn('+233200000002', 'poster'); // seeded chop bar
  const workerA = await signIn('+233241110001', 'worker'); // Android worker
  const workerC = await signIn('+233241110003', 'worker'); // a third applicant, for the slot limit
  const phoneB = '+233241110002'; // USSD worker: no account until they apply
  const admin = await signIn('+233200000001', 'worker'); // seeded admin; role on sign-in is ignored for existing users

  // 1. Poster posts "Waiter, Sat, GHS80", 2 slots.
  const sat = new Date();
  sat.setUTCDate(sat.getUTCDate() + ((6 - sat.getUTCDay() + 7) % 7 || 7));
  sat.setUTCHours(10, 0, 0, 0);
  const job = await call('POST', '/v1/jobs', {
    token: poster.token,
    body: {
      title: 'Waiter',
      category: 'hospitality',
      pay_amount_pesewas: 8000,
      pay_unit: 'shift',
      area: 'Adum',
      landmark: 'Behind Adum post office',
      starts_at: sat.toISOString(),
      duration_minutes: 480,
      slots: 2,
    },
  });
  const code: string = job.json?.short_code;
  record('1. Poster posts Waiter, Sat, GHS80, 2 slots → short code', job.status === 201 && /^J\d{4}$/.test(code ?? ''),
    `${job.status}, short_code ${code}, pay_amount_pesewas ${job.json?.pay_amount_pesewas}`, 'jobs');

  // 2. Worker A applies offline via /v1/sync; the same op is replayed.
  await call('PUT', '/v1/me/devices', { token: workerA.token, body: { platform: 'android', token: 'demo-fcm-token-A' } });
  const op = { id: uuid(), type: 'APPLY', payload: { job_id: job.json.id, channel: 'android' } };
  const first = await call('POST', '/v1/sync', { token: workerA.token, body: { ops: [op] } });
  const replay = await call('POST', '/v1/sync', { token: workerA.token, body: { ops: [op] } });
  const countA = await db.query('SELECT count(*)::int AS n FROM applications WHERE job_id = $1 AND worker_id = $2', [job.json.id, workerA.id]);
  // Compared by value: the stored result comes back out of jsonb, which keeps
  // its own key order. JSON objects are unordered, so that is the same result.
  const sorted = (x: any): any =>
    Array.isArray(x) ? x.map(sorted)
      : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])]))
      : x;
  const same = JSON.stringify(sorted(first.json)) === JSON.stringify(sorted(replay.json));
  record('2. Worker A applies via /v1/sync, replay → one application',
    first.json?.results?.[0]?.status === 'ok' && same && countA.rows[0].n === 1,
    `first ${first.json?.results?.[0]?.status}, replay identical ${same}, rows ${countA.rows[0].n}`, 'jobs + platform/idempotency');

  // 3. Worker B finds the job over USSD and applies. The skill's `1*1*1*1*1`
  // assumed a "type" screen that was dropped (architecture.md §7), and the
  // area list is ordered by start time, so B browses Adum to see it, then
  // applies by its code, as the demo says ("finds J4821").
  const list = await dial(phoneB, ['1', '1']);
  const applied = await dial(phoneB, [code, '1']);
  record('3. Worker B finds the job over USSD and applies',
    applied.startsWith('END Applied'),
    `Adum list shows ${code}: ${list.includes(`${code.slice(1)}. `)}; apply reply "${applied.replace(/\n/g, ' ')}"`, 'channels/ussd → jobs');

  // C applies too, so a third accept has someone to accept.
  await call('POST', `/v1/jobs/${job.json.id}/applications`, { token: workerC.token, key: uuid(), body: {} });

  // 4. Poster accepts A and B; a third accept is SLOTS_FULL.
  const apps = await call('GET', `/v1/jobs/${job.json.id}/applications`, { token: poster.token });
  const bId = (await db.query('SELECT id FROM users WHERE phone = $1', [phoneB])).rows[0]?.id;
  const appOf = (workerId: string) => apps.json.items.find((a: any) => a.worker_id === workerId)?.application_id;
  const accA = await call('POST', `/v1/applications/${appOf(workerA.id)}/accept`, { token: poster.token, key: uuid() });
  const accB = await call('POST', `/v1/applications/${appOf(bId)}/accept`, { token: poster.token, key: uuid() });
  const accC = await call('POST', `/v1/applications/${appOf(workerC.id)}/accept`, { token: poster.token, key: uuid() });
  record('4. Poster accepts A and B; a third accept → SLOTS_FULL',
    accA.status === 201 && accB.status === 201 && accC.json?.error?.code === 'SLOTS_FULL',
    `A ${accA.status}, B ${accB.status}, C ${accC.status} ${accC.json?.error?.code ?? ''}`, 'jobs (acceptApplicant)');

  // 5. Notifications: push for A, SMS for B.
  const notes = await db.query(
    `SELECT u.phone, n.channel, n.status FROM notification_log n JOIN users u ON u.id = n.recipient_id
     WHERE n.template LIKE 'application_accepted%' AND u.phone IN ($1, $2)`,
    [workerA.phone, phoneB],
  );
  const has = (phone: string, channel: string) => notes.rows.some((r) => r.phone === phone && r.channel === channel && r.status === 'sent');
  record('5. Notifications: push for A, SMS for B',
    has(workerA.phone, 'push') && has(phoneB, 'sms'),
    notes.rows.map((r) => `${r.phone === workerA.phone ? 'A' : 'B'} ${r.channel} ${r.status}`).join(', '), 'notifications');

  // 6. Both sides confirm. Poster marks B paid; B says "not paid" on USSD → report in the admin queue.
  const agA = accA.json?.id;
  const agB = accB.json?.id;
  for (const [ag, who] of [[agA, workerA.token], [agA, poster.token], [agB, poster.token]] as const) {
    await call('POST', `/v1/agreements/${ag}/complete`, { token: who, key: uuid() });
  }
  await call('POST', `/v1/agreements/${agB}/paid`, { token: poster.token, key: uuid(), body: { declaration: 'marked_paid' } });
  const notPaid = await dial(phoneB, ['3', code.slice(1), '1', '2']); // lists are picked by job number
  const queue = await call('GET', '/v1/admin/reports?status=open&type=not_paid', { token: admin.token });
  const inQueue = !!queue.json?.items?.some((r: any) => r.agreement_id === agB);
  record('6. Both confirm; B says "not paid" on USSD → not_paid report in the admin queue',
    notPaid.startsWith('END') && inQueue,
    `USSD "${notPaid.replace(/\n/g, ' ')}"; in admin queue ${inQueue}`, 'payments → tasks; channels/ussd');

  // 7. A's change feed shows the agreement and its completion.
  const changes = await call('GET', '/v1/sync/changes', { token: workerA.token });
  const ag = changes.json?.agreements?.find((a: any) => a.id === agA);
  record('7. GET /v1/sync/changes for A shows the agreement + completion',
    !!ag?.completion?.worker_confirmed_at && !!ag?.completion?.poster_confirmed_at,
    ag ? `agreement ${ag.short_code ?? ag.id}, both confirmed ${!!ag.completion?.worker_confirmed_at && !!ag.completion?.poster_confirmed_at}` : 'agreement missing',
    'channels/sync (pullChanges)');

  console.log('\n| Step | Result | Detail | Owner |\n|---|---|---|---|');
  for (const r of results) console.log(`| ${r.step} | ${r.ok ? '✅' : '❌'} | ${r.detail} | ${r.owner} |`);
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.end());
