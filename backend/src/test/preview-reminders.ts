/** Local rehearsal. All fixture and queue writes roll back together. */
import { makeUser } from './db.ts';
import { getPool, closePool } from '../platform/db/pool.ts';
import { up } from '../platform/db/migrate.ts';
import { createFakeProviders } from '../platform/providers/fakes.ts';
import * as jobs from '../modules/jobs/index.ts';
import * as tasks from '../modules/tasks/index.ts';
import { runScheduledNotifications } from '../modules/notifications/index.ts';

const scenario = process.argv[2];
if (!scenario || !['neither', 'worker', 'poster', 'both', 'dispute'].includes(scenario))
  throw new Error('Choose neither, worker, poster, both or dispute.');
const db = new URL(process.env.DATABASE_URL ?? '');
if (
  process.env.NODE_ENV !== 'test' ||
  db.hostname !== '127.0.0.1' ||
  db.pathname !== '/werk_reminder_preview' ||
  db.search
)
  throw new Error('Use a dedicated local werk_reminder_preview database in test mode.');

async function preview() {
  await up();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const worker = await makeUser(client);
    const poster = await makeUser(client, { role: 'poster' });
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(9, 0, 0, 0);
    const job = await jobs.postJob(client, {
      posterId: poster.id,
      title: 'Event waiter',
      category: 'hospitality',
      payAmountPesewas: 15000,
      payUnit: 'shift',
      area: 'Adum',
      landmark: 'Post office',
      startsAt: start,
      durationMinutes: 480,
      slots: 1,
      requiresVerifiedWorker: false,
    });
    const application = await jobs.applyToJob(client, {
      applicationId: crypto.randomUUID(),
      jobId: job.id,
      workerId: worker.id,
      workerTier: 'phone',
    });
    const agreement = await jobs.acceptApplicant(client, {
      applicationId: application.id,
      posterId: poster.id,
    });
    const parties = { agreementId: agreement.id, workerId: worker.id, posterId: poster.id };
    const providers = createFakeProviders();
    async function tick(hours: number, label: string) {
      const now = new Date(start.getTime() + hours * 3_600_000);
      const result = await runScheduledNotifications(
        (fn) => fn(client),
        providers,
        () => now,
      );
      console.log('\n' + label);
      if (result.failed) throw new Error('Simulated delivery failed');
      if (!result.sent) console.log('  No SMS');
      for (const msg of providers.sms.sent.splice(0)) {
        console.log(msg.to === worker.phone ? '  Worker' : '  Poster', '-', msg.body);
      }
    }
    console.log('\nEvent waiter | Adum | 09:00 - 17:00 Ghana time | ' + agreement.short_code);
    await tick(-3, '06:00 | Three hours before work');
    await tick(-2, '07:00 | Two hours before work');
    await tick(-1, '08:00 | Check for duplicate reminders');
    if (scenario === 'worker' || scenario === 'both')
      await tasks.confirmDone(client, { ...parties, actorId: worker.id });
    if (scenario === 'poster' || scenario === 'both')
      await tasks.confirmDone(client, { ...parties, actorId: poster.id });
    if (scenario === 'dispute')
      await tasks.openReport(client, {
        ...parties,
        reportId: crypto.randomUUID(),
        reporterId: worker.id,
        type: 'unsafe',
      });
    await tick(55, '47 hours after work ends');
    await tick(56, '48 hours after work ends');
    await tick(57, '49 hours after work ends | Check for duplicates');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

try {
  await preview();
} finally {
  await closePool();
}
