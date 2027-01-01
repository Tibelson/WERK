import { createHash } from 'node:crypto';
import { withTransaction, type Tx } from '../../platform/db/pool.ts';
import { runOnce } from '../../platform/idempotency.ts';
import { isDomainError } from '../../platform/errors.ts';
import type { Providers } from '../../platform/providers/index.ts';
import * as identity from '../../modules/identity/index.ts';
import * as jobs from '../../modules/jobs/index.ts';
import * as tasks from '../../modules/tasks/index.ts';
import * as payments from '../../modules/payments/index.ts';
import * as notifications from '../../modules/notifications/index.ts';
import { afterPayment } from '../after-commit.ts';
import * as screen from './screens/menus.ts';

/**
 * USSD: a translator only (rules/ussd-sms.md). It turns the aggregator's
 * `text` path into a screen, calling the same module use cases as http and
 * sync for anything that writes.
 *
 * **No session store.** Africa's Talking resends the whole path on every key
 * press (`1*2*1`), so the path *is* the session; replaying it is deterministic
 * and nothing is lost if a callback lands on another server. Lists change
 * between presses, so a choice from one is the job's code, never its position:
 * the path then names the same job on every replay. Every write runs
 * under an idempotency key derived from (sessionId, path), so an aggregator
 * retry of the same press never applies twice.
 */

export type UssdRequest = { sessionId: string; phoneNumber: string; text: string };

/** A job code as typed: lists show only its digits, which every keypad has. */
const JOB_CODE = /^J?\d{4,6}$/i;
const toCode = (key: string) => `J${key.replace(/^J/i, '')}`;
const PAGE = 3;
const REPORT_TYPES = ['no_show', 'not_paid', 'unsafe', 'other'] as const;

const upTo = (n: number) => new RegExp(`^[1-${n}]$`);

/**
 * The keys the screen at `path` offers; null once the flow has ended. Only the
 * shape of the menu counts, never the database, so the same keys always read
 * the same way. A code that is not on the list still fits: `screen.notOnList`.
 */
function offered(path: string[]): RegExp | null {
  const [first, ...rest] = path;
  if (first === undefined) return /^([1-5]|J?\d{4,6})$/i;
  if (JOB_CODE.test(first)) return rest.length === 0 ? upTo(2) : null;
  switch (first) {
    case '1': {
      if (rest.length === 0) return upTo(screen.AREAS.length);
      const list = rest.slice(1);
      const picked = list.findIndex((t) => t !== '9');
      if (picked === -1) return /^(9|J?\d{4,6})$/i;
      return picked === list.length - 1 ? upTo(2) : null;
    }
    case '3':
      return [JOB_CODE, upTo(2), upTo(2)][rest.length] ?? null;
    case '4':
      return [JOB_CODE, upTo(REPORT_TYPES.length)][rest.length] ?? null;
    case '5':
      return /./; // a name, or an answer accountFlow checks itself
    default:
      return null;
  }
}

/**
 * The choices behind the aggregator's `text`. `0` (Back) undoes the last one.
 * A key the screen didn't offer is skipped: it is resent for the rest of the
 * session, and would otherwise block every choice after it.
 */
export function readKeys(text: string): { path: string[]; wrongKey: boolean } {
  const path: string[] = [];
  let wrongKey = false;
  for (const raw of text.split('*')) {
    const key = raw.trim();
    if (key === '') continue;
    wrongKey = key !== '0' && !offered(path)?.test(key);
    if (key === '0') path.pop();
    else if (!wrongKey) path.push(key);
  }
  return { path, wrongKey };
}

/** A stable UUID for one write in one session, so a retried press is a replay. */
function keyFor(sessionId: string, path: string[], what: string): string {
  const h = createHash('sha256').update(`ussd:${sessionId}:${path.join('*')}:${what}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Normalise the aggregator's number to E.164 Ghana; anything else is not ours. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+233\d{9}$/.test(digits)) return digits;
  if (/^233\d{9}$/.test(digits)) return `+${digits}`;
  if (/^0\d{9}$/.test(digits)) return `+233${digits.slice(1)}`;
  return null;
}

export async function handleUssd(req: UssdRequest, providers: Providers): Promise<string> {
  const phone = normalisePhone(req.phoneNumber);
  if (!phone) return screen.refused('WERK works with Ghana numbers only.');
  const { path, wrongKey } = readKeys(req.text);
  const ctx = { ...req, phone, path, wrongKey, providers };

  try {
    if (path.length === 0) return screen.main(wrongKey);
    const [first, ...rest] = path;
    if (JOB_CODE.test(first!)) return await jobFlow(ctx, toCode(first!), rest, 1);
    switch (first) {
      case '1':
        return await findWork(ctx, rest);
      case '2':
        return await myApplications(ctx);
      case '3':
        return await confirmFlow(ctx, rest);
      case '4':
        return await reportFlow(ctx, rest);
      case '5':
        return await accountFlow(ctx, rest);
      default:
        return screen.main(true);
    }
  } catch (err) {
    // An expected refusal reads as a sentence; anything else must still end
    // the session cleanly rather than leave a handset hanging.
    if (isDomainError(err)) return screen.refused(err.message);
    throw err;
  }
}

type Ctx = UssdRequest & { phone: string; path: string[]; wrongKey: boolean; providers: Providers };

const read = <T>(fn: (tx: Tx) => Promise<T>) => withTransaction(fn);

/** The signed-up user behind this phone, if any. Viewing never creates one. */
const currentUser = (phone: string) => read((tx) => identity.getUserByPhone(tx, phone));

// ───────────────────────────────── find work ─────────────────────────────────

async function findWork(ctx: Ctx, rest: string[]): Promise<string> {
  const area = screen.AREAS[Number(rest[0]) - 1];
  if (!area) return screen.chooseArea(ctx.wrongKey);

  // Leading 9s page through the list; the next choice is the code of a job.
  let page = 0;
  let i = 1;
  while (rest[i] === '9') {
    page += 1;
    i += 1;
  }
  const picked = rest[i];
  if (picked !== undefined) {
    const code = toCode(picked);
    return jobFlow(ctx, code, rest.slice(i + 1), i + 2, screen.notOnList(code));
  }

  const all = await read((tx) =>
    jobs.browseJobs(tx, { area: area.value ?? undefined, from: new Date(), limit: PAGE * (page + 1) + 1 }),
  );
  const shown = all.slice(PAGE * page, PAGE * (page + 1));
  const hasMore = all.length > PAGE * (page + 1);

  if (page > 0 && shown.length === 0) return screen.notOnList();
  return screen.jobList(shown, hasMore, ctx.wrongKey);
}

/** A job a worker can still take: open and not started, as in the list. */
async function jobView(code: string) {
  return read(async (tx) => {
    const j = await jobs.getJobByShortCode(tx, code);
    if (!j || j.status !== 'open' || new Date(j.starts_at) < new Date()) return null;
    const accepted = await jobs.countAccepted(tx, j.id);
    return { job: j, view: { ...j, slots_remaining: Math.max(0, j.slots - accepted) } };
  });
}

/**
 * Job screen, then apply or SMS the details. `depth` is the path length up to
 * the job; `notOpen` is what to say when no open job has this code (any more).
 */
async function jobFlow(ctx: Ctx, code: string, rest: string[], depth: number, notOpen = screen.jobNotFound(code)): Promise<string> {
  const found = await jobView(code);
  if (!found) return notOpen;
  if (rest.length === 0) return screen.job(found.view, ctx.wrongKey);

  const path = ctx.path.slice(0, depth + 1);
  if (rest[0] === '2') {
    await read((tx) =>
      notifications.notify(tx, ctx.providers, {
        eventKey: keyFor(ctx.sessionId, path, 'details'),
        event: { kind: 'job_details', to: { userId: null, phone: ctx.phone }, text: screen.jobDetailsSms(found.view) },
      }),
    );
    return screen.detailsSent(code);
  }

  // Apply: the account is made here, on the first write, never on a view.
  const worker = await read((tx) => identity.ussdWorker(tx, ctx.phone));
  const outcome = await read((tx) =>
    runOnce(tx, { key: keyFor(ctx.sessionId, path, 'apply'), userId: worker.id, opType: 'APPLY' }, (t) =>
      jobs.applyToJob(t, {
        applicationId: keyFor(ctx.sessionId, path, 'apply'),
        jobId: found.job.id,
        workerId: worker.id,
        channel: 'ussd',
        workerTier: worker.verification_tier,
      }),
    ),
  );
  if (outcome.status === 'rejected') {
    switch (outcome.reason) {
      case 'ALREADY_APPLIED':
        return screen.refused(`You already applied to ${code}. We will SMS you when the poster replies.`);
      case 'JOB_FILLED':
        return screen.refused(`Sorry, ${code} is filled. Dial again for other jobs.`);
      case 'NOT_ALLOWED':
        return screen.refused(`${code} is only open to ID-verified workers.`);
      default:
        return screen.unavailable();
    }
  }
  return worker.name ? screen.applied(code) : screen.appliedAddName(code);
}

// ────────────────────────────── my applications ──────────────────────────────

async function myApplications(ctx: Ctx): Promise<string> {
  const user = await currentUser(ctx.phone);
  if (!user) return screen.myApplications([]);
  const rows = await read(async (tx) => {
    const apps = await jobs.listApplicationsForWorker(tx, user.id, 3);
    return Promise.all(
      apps.map(async (a) => {
        const j = await jobs.getJob(tx, a.job_id);
        return { short_code: j?.short_code ?? '-', title: j?.title ?? '', status: a.status };
      }),
    );
  });
  return screen.myApplications(rows);
}

// ─────────────────────────── confirm done / report ───────────────────────────

/** The worker's agreements among their 10 most recent, newest first. */
async function myAgreements(userId: string) {
  return read(async (tx) => {
    const list = await jobs.listAgreementsForUser(tx, userId, 10);
    return list.filter((a) => a.worker_id === userId);
  });
}

async function pickAgreement(ctx: Ctx, rest: string[], title: string) {
  const user = await currentUser(ctx.phone);
  if (!user) return { screen: screen.chooseAgreement(title, []) };
  const list = await myAgreements(user.id);
  if (list.length === 0 || rest[0] === undefined) {
    return { screen: screen.chooseAgreement(title, list.slice(0, PAGE), ctx.wrongKey) };
  }
  // Not only among the three shown: newer ones may have pushed it off the page.
  const code = toCode(rest[0]);
  const picked = list.find((a) => a.short_code === code);
  if (!picked) return { screen: screen.notOnList(code) };
  return { user, agreement: picked };
}

async function confirmFlow(ctx: Ctx, rest: string[]): Promise<string> {
  const p = await pickAgreement(ctx, rest, 'Which job did you finish?');
  if (!('agreement' in p) || !p.agreement) return p.screen!;
  const { user, agreement: a } = p;
  const code = a.short_code;

  if (rest[1] === undefined) return screen.doneQuestion(a, ctx.wrongKey);
  if (rest[1] === '2') return screen.notDone();

  const donePath = ctx.path.slice(0, 3);
  const done = await read((tx) =>
    runOnce(tx, { key: keyFor(ctx.sessionId, donePath, 'done'), userId: user.id, opType: 'COMPLETE' }, (t) =>
      tasks.confirmDone(t, { agreementId: a.id, actorId: user.id, workerId: a.worker_id, posterId: a.poster_id }),
    ),
  );
  if (done.status === 'rejected') return done.reason === 'REPORT_OPEN' ? screen.onHold() : screen.unavailable();

  if (rest[2] === undefined) return screen.paidQuestion(code, ctx.wrongKey);

  const declaration = rest[2] === '1' ? 'confirmed_received' : 'not_received';
  const paid = await read((tx) =>
    runOnce(
      tx,
      { key: keyFor(ctx.sessionId, ctx.path.slice(0, 4), 'paid'), userId: user.id, opType: 'PAID' },
      (t) =>
        payments.recordPayment(t, {
          agreementId: a.id,
          actorId: user.id,
          declaration,
          workerId: a.worker_id,
          posterId: a.poster_id,
        }),
    ),
  );
  if (paid.status === 'rejected') return screen.unavailable();
  await afterPayment(ctx.providers, a, declaration);
  if (declaration === 'confirmed_received') return screen.paidYes();
  // The payments module opens the dispute itself when the poster had marked it paid.
  return paid.result.disputeReportId ? screen.paidNoDisputed() : screen.paidNoLate();
}

async function reportFlow(ctx: Ctx, rest: string[]): Promise<string> {
  const p = await pickAgreement(ctx, rest, 'Which job has the problem?');
  if (!('agreement' in p) || !p.agreement) return p.screen!;
  const { user, agreement: a } = p;

  const type = REPORT_TYPES[Number(rest[1]) - 1];
  if (!type) return screen.reportType(a.short_code, ctx.wrongKey);

  const key = keyFor(ctx.sessionId, ctx.path.slice(0, 3), 'report');
  const outcome = await read((tx) =>
    runOnce(tx, { key, userId: user.id, opType: 'REPORT' }, (t) =>
      tasks.openReport(t, {
        reportId: key,
        agreementId: a.id,
        reporterId: user.id,
        type,
        details: 'Reported over USSD.',
        workerId: a.worker_id,
        posterId: a.poster_id,
      }),
    ),
  );
  return outcome.status === 'ok' ? screen.reported(a.short_code) : screen.unavailable();
}

// ──────────────────────────────── my account ────────────────────────────────

async function accountFlow(ctx: Ctx, rest: string[]): Promise<string> {
  const user = await currentUser(ctx.phone);
  if (!user) return screen.noAccount();

  // An agent registered this number: its owner says whether that was them.
  if (!user.confirmed_at) {
    const answer = rest.find((t) => t === '1' || t === '2');
    if (!answer) return screen.confirmRegistration(user.name, user.area, rest.length > 0);
    const result = await read((tx) => identity.answerRegistration(tx, { phone: ctx.phone, accept: answer === '1' }));
    return result === 'removed' ? screen.registrationRemoved() : screen.registrationConfirmed();
  }

  // No name yet (made by a first USSD apply): ask for it, once.
  if (!user.name) {
    if (rest[0] === undefined) return screen.askName();
    const name = rest.join(' ').trim();
    await read((tx) => identity.updateMe(tx, user.id, { name: name.slice(0, 80) }));
    return screen.nameSaved();
  }

  const stats = await read((tx) => identity.getWorkerStats(tx, user.id));
  return screen.account({
    name: user.name,
    area: user.area,
    tier: user.verification_tier,
    jobsDone: stats?.jobs_completed ?? 0,
  });
}
