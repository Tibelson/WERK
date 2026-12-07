/**
 * Demo seed data (`npm run seed -w backend`, or `npm run be:seed`).
 *
 * Builds the world the demo in architecture.md §16 starts from: an admin, two
 * posters, three workers, an agent, open jobs in every USSD area, one finished
 * and rated job, one payment dispute in the admin queue and one ID waiting for
 * review. The demo's own job (the waiter shift posted live) is NOT seeded.
 *
 * Every business row goes through the **same module use cases** the API uses,
 * so the seed cannot create a state the product itself could not. Only users
 * are inserted directly: no use case makes an admin, on purpose.
 *
 * Idempotent: if the seed's admin already exists it stops, so running it
 * twice never doubles the data. `npm run db:reset` first for a clean slate.
 *
 * The phone numbers are fictional demo numbers. Sign in with any of them: the
 * backend returns `dev_code` outside production.
 */
import { up } from '../../backend/src/platform/db/migrate.ts';
import { withTransaction, closePool, type Tx } from '../../backend/src/platform/db/pool.ts';
import * as identity from '../../backend/src/modules/identity/index.ts';
import * as jobs from '../../backend/src/modules/jobs/index.ts';
import * as tasks from '../../backend/src/modules/tasks/index.ts';
import * as payments from '../../backend/src/modules/payments/index.ts';
import * as notifications from '../../backend/src/modules/notifications/index.ts';

type Role = 'worker' | 'poster' | 'agent' | 'admin';

const CAST = {
  admin: { phone: '+233200000001', name: 'WERK Admin', role: 'admin', area: 'Adum' },
  chopBar: { phone: '+233200000002', name: 'Auntie Ama Chop Bar', role: 'poster', area: 'Adum' },
  events: { phone: '+233200000003', name: 'Kumasi Events Co.', role: 'poster', area: 'Ayeduase' },
  kwesi: { phone: '+233240000001', name: 'Kwesi Boateng', role: 'worker', area: 'Adum' },
  esi: { phone: '+233240000002', name: 'Esi Owusu', role: 'worker', area: 'Ayeduase' },
  yaw: { phone: '+233240000003', name: 'Yaw Mensah', role: 'worker', area: 'Suame' },
  agent: { phone: '+233270000001', name: 'Kofi (WERK agent)', role: 'agent', area: 'Kejetia' },
} as const satisfies Record<string, { phone: string; name: string; role: Role; area: string }>;

type Key = keyof typeof CAST;

async function makeUser(tx: Tx, c: (typeof CAST)[Key]): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `INSERT INTO users (phone, name, role, area, created_via) VALUES ($1,$2,$3,$4,'app') RETURNING id`,
    [c.phone, c.name, c.role, c.area],
  );
  const id = rows[0]!.id;
  if (c.role === 'worker' || c.role === 'agent') {
    await tx.query(`INSERT INTO worker_profiles (user_id) VALUES ($1)`, [id]);
  } else if (c.role === 'poster') {
    await tx.query(
      `INSERT INTO poster_profiles (user_id, type, business_name) VALUES ($1, 'business', $2)`,
      [id, c.name],
    );
  }
  return id;
}

/**
 * The finished and disputed jobs start shortly after seeding: postJob rightly
 * refuses a start in the past, and the seed does not go around the use case
 * to backdate rows. Confirming before the start time is allowed.
 */
const soon = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const day = (d: number, hour: number) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() + d);
  t.setUTCHours(hour, 0, 0, 0); // Ghana is UTC+0
  return t;
};

async function main() {
  await up();

  const already = await withTransaction((tx) => identity.getUserByPhone(tx, CAST.admin.phone));
  if (already) {
    console.log('Seed data is already there. Run `npm run db:reset` first for a clean slate.');
    return;
  }

  await withTransaction(async (tx) => {
    const id = {} as Record<Key, string>;
    for (const k of Object.keys(CAST) as Key[]) id[k] = await makeUser(tx, CAST[k]);

    // Profiles through the identity use case.
    await identity.updateMe(tx, id.kwesi, { categories: ['hospitality', 'events'], bio: 'Two years waiting tables in Adum.' });
    await identity.updateMe(tx, id.esi, { categories: ['retail', 'stocktaking'] });
    await identity.updateMe(tx, id.yaw, { categories: ['moving', 'errands'], bio: 'Strong, reliable, has a bicycle.' });

    // ── open jobs, one or more in every USSD area ──
    const post = (posterId: string, j: Omit<jobs.PostJobInput, 'posterId'>) => jobs.postJob(tx, { posterId, ...j });
    await post(id.chopBar, { title: 'Kitchen helper', category: 'hospitality', payAmountPesewas: 6000, payUnit: 'shift', area: 'Adum', landmark: 'Behind Adum post office', startsAt: day(2, 8), durationMinutes: 480, slots: 2 });
    await post(id.chopBar, { title: 'Dishwasher', category: 'cleaning', payAmountPesewas: 1200, payUnit: 'hour', area: 'Adum', landmark: 'Behind Adum post office', startsAt: day(3, 16), durationMinutes: 300, slots: 1 });
    await post(id.events, { title: 'Wedding usher', category: 'events', payAmountPesewas: 10000, payUnit: 'shift', area: 'Ayeduase', landmark: 'Near KNUST Commercial Area', startsAt: day(4, 9), durationMinutes: 540, slots: 4 });
    await post(id.events, { title: 'Chair and canopy setup', category: 'moving', payAmountPesewas: 5000, payUnit: 'task', area: 'Ayeduase', startsAt: day(4, 6), durationMinutes: 180, slots: 3 });
    await post(id.events, { title: 'Stock count, phone shop', category: 'stocktaking', payAmountPesewas: 8000, payUnit: 'shift', area: 'Suame', landmark: 'Suame roundabout', startsAt: day(5, 8), durationMinutes: 480, slots: 2, requiresVerifiedWorker: true });
    await post(id.chopBar, { title: 'Market delivery runner', category: 'errands', payAmountPesewas: 3000, payUnit: 'task', area: 'Kejetia', landmark: 'Kejetia market, gate 3', startsAt: day(1, 7), durationMinutes: 240, slots: 2 });
    await post(id.events, { title: 'Shop assistant', category: 'retail', payAmountPesewas: 7000, payUnit: 'shift', area: 'Kejetia', startsAt: day(6, 9), durationMinutes: 480, slots: 1 });

    // ── a finished, paid and rated job (Yaw) ──
    const moving = await post(id.events, { title: 'Office move', category: 'moving', payAmountPesewas: 15000, payUnit: 'task', area: 'Suame', startsAt: soon(30), durationMinutes: 360, slots: 1 });
    const yawApp = await jobs.applyToJob(tx, { applicationId: crypto.randomUUID(), jobId: moving.id, workerId: id.yaw, channel: 'android', workerTier: 'phone' });
    const yawAg = await jobs.acceptApplicant(tx, { applicationId: yawApp.id, posterId: id.events });
    const yawParties = { agreementId: yawAg.id, workerId: id.yaw, posterId: id.events };
    await tasks.confirmDone(tx, { ...yawParties, actorId: id.yaw });
    await tasks.confirmDone(tx, { ...yawParties, actorId: id.events });
    await payments.recordPayment(tx, { ...yawParties, actorId: id.events, declaration: 'marked_paid' });
    await payments.recordPayment(tx, { ...yawParties, actorId: id.yaw, declaration: 'confirmed_received' });
    await notifications.rate(tx, { agreementId: yawAg.id, raterId: id.events, rateeId: id.yaw, stars: 5, comment: 'On time and careful.' });
    await identity.incrementJobsCompleted(tx, id.yaw);

    // ── a payment dispute waiting in the admin queue (Kwesi) ──
    const shift = await post(id.chopBar, { title: 'Weekend waiter', category: 'hospitality', payAmountPesewas: 8000, payUnit: 'shift', area: 'Adum', startsAt: soon(45), durationMinutes: 480, slots: 1 });
    const kApp = await jobs.applyToJob(tx, { applicationId: crypto.randomUUID(), jobId: shift.id, workerId: id.kwesi, channel: 'ussd', workerTier: 'phone' });
    const kAg = await jobs.acceptApplicant(tx, { applicationId: kApp.id, posterId: id.chopBar });
    const kParties = { agreementId: kAg.id, workerId: id.kwesi, posterId: id.chopBar };
    await tasks.confirmDone(tx, { ...kParties, actorId: id.kwesi });
    await payments.recordPayment(tx, { ...kParties, actorId: id.chopBar, declaration: 'marked_paid' });
    // Poster says paid, worker says not received: the report opens itself.
    await payments.recordPayment(tx, { ...kParties, actorId: id.kwesi, declaration: 'not_received' });

    // ── an ID waiting for review (Esi) ──
    await identity.submitVerification(tx, { userId: id.esi, idType: 'ghana_card', idNumber: 'GHA-000000000-0', imageKey: null, consent: true });
  });

  console.log('Seeded. Sign in with any of these demo numbers (the code comes back as dev_code):');
  for (const c of Object.values(CAST)) console.log(`  ${c.role.padEnd(6)} ${c.phone}  ${c.name}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
