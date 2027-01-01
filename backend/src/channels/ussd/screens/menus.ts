import { con, end, ghs, when, whenFull, clip, squeeze } from './format.ts';

/**
 * Every USSD screen WERK shows, as pure functions of the data they display.
 * The menu tree is in docs/architecture.md §7; each flow is at most 5 screens
 * from dialing to END. Strings are checked against 160 characters by
 * `__tests__/screens.test.ts` and by the ussd-length hook.
 *
 * One look for all of them: what this is, then one option per line as
 * "1. Label", with "0. Back" last. Jobs are numbered by their code ("4821. Waiter"
 * for J4821), because a position in a list can mean another job a moment later.
 * A `wrongKey` screen is the same screen again with a line on top. SMS reminders
 * say "option 3" and "choose 5", so the main menu keeps its numbers.
 */

export type JobLine = { short_code: string; title: string; pay_amount_pesewas: number | string; pay_unit: string; starts_at: Date | string };
export type JobView = JobLine & { area: string; landmark: string | null; duration_minutes: number | null; slots_remaining: number };
export type AgreementLine = { short_code: string; job_title: string; starts_at: Date | string };

const oops = (wrongKey: boolean) => (wrongKey ? 'Wrong key. Try again.\n' : '');

/** The key that picks a job from a list: the digits of its code. */
const jobKey = (shortCode: string) => shortCode.replace(/^J/, '');

// ── main ──
export const main = (wrongKey = false) =>
  con(
    `${wrongKey ? oops(true) : 'Welcome to WERK\n'}1. Find work\n2. My applications\n3. Confirm job done\n4. Report a problem\n5. My account\nOr type a job code, like J4821`,
  );

// ── find work ──
export const AREAS = [
  { label: 'Adum', value: 'Adum' },
  { label: 'KNUST/Ayeduase', value: 'Ayeduase' },
  { label: 'Suame', value: 'Suame' },
  { label: 'Kejetia', value: 'Kejetia' },
  { label: 'Any area', value: null },
] as const;

export const chooseArea = (wrongKey = false) =>
  con(`${oops(wrongKey)}Where do you want to work?\n${AREAS.map((a, i) => `${i + 1}. ${a.label}`).join('\n')}\n0. Back`);

function length(minutes: number | null): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return `, ${h} ${h === 1 ? 'hour' : 'hours'}`;
  return h === 0 ? `, ${m} min` : `, ${h}h ${m}m`;
}

const pay = (j: JobLine) => `${ghs(j.pay_amount_pesewas)}/${j.pay_unit}`;
const weekday = (d: Date | string) => when(d).split(' ')[0];

export function jobList(jobs: JobLine[], hasMore: boolean, wrongKey = false) {
  if (jobs.length === 0) return end('No open jobs there right now.\nDial again later or try another area.');
  return con(
    squeeze(jobs.map((j) => j.title), (titles) => {
      const rows = jobs.map((j, i) => `${jobKey(j.short_code)}. ${titles[i]}\n${weekday(j.starts_at)}, ${pay(j)}`);
      return `${wrongKey ? 'Wrong key. ' : ''}Type the job number:\n${rows.join('\n')}\n${hasMore ? '9. More\n' : ''}0. Back`;
    }),
  );
}

/** A code with no open job (or agreement) behind it, or a page past the end. */
export const notOnList = (what = 'That number') => con(`${what} is not on the list now.\n0. Back`);

export function job(j: JobView, wrongKey = false) {
  const left = `${j.slots_remaining} ${j.slots_remaining === 1 ? 'place' : 'places'} left`;
  return con(
    squeeze([j.title, j.landmark ? `${j.area}, ${j.landmark}` : j.area], ([title, where]) =>
      `${oops(wrongKey)}${j.short_code} ${title}\n${where}\n${whenFull(j.starts_at)}${length(j.duration_minutes)}\n${pay(j)}, ${left}\n1. Apply\n2. Get details by SMS\n0. Back`,
    ),
  );
}

export const jobNotFound = (code: string) => end(`No open job with code ${clip(code, 8)}.\nCheck the code and dial again.`);
export const applied = (code: string) => end(`Applied to ${code}.\nWe will SMS you when the poster replies.`);
export const detailsSent = (code: string) => end(`Details of ${code} sent by SMS.`);
export const jobDetailsSms = (j: JobView) =>
  `${j.short_code} ${j.title}. ${j.area}${j.landmark ? `, ${j.landmark}` : ''}. ${whenFull(j.starts_at)}${length(j.duration_minutes)}. ${pay(j)}. Apply: dial and enter ${j.short_code}.`;

// ── my applications ──
/** The same words as the apps (docs/design-system.md, "Words"). */
const APPLICATION_STATUS: Record<string, string> = {
  pending: 'Applied',
  accepted: 'Accepted',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

export function myApplications(rows: { short_code: string; title: string; status: string }[]) {
  if (rows.length === 0) return end('You have no applications yet.\nDial again and choose 1 to find work.');
  return end(
    squeeze(rows.map((r) => r.title), (titles) =>
      ['My applications', ...rows.map((r, i) => `${r.short_code} ${titles[i]}: ${APPLICATION_STATUS[r.status] ?? r.status}`)].join('\n'),
    ),
  );
}

// ── agreements (confirm / report) ──
export function chooseAgreement(title: string, rows: AgreementLine[], wrongKey = false) {
  if (rows.length === 0) return end('You have no accepted jobs yet.\nDial again and choose 1 to find work.');
  return con(
    squeeze(rows.map((a) => a.job_title), (titles) =>
      `${oops(wrongKey)}${title}\n${rows.map((a, i) => `${jobKey(a.short_code)}. ${titles[i]}, ${weekday(a.starts_at)}`).join('\n')}\n0. Back`,
    ),
  );
}

export const doneQuestion = (a: AgreementLine, wrongKey = false) =>
  con(
    squeeze([a.job_title], ([title]) => `${oops(wrongKey)}${a.short_code} ${title}\nDid you finish the work?\n1. Yes, done\n2. Not done\n0. Back`),
  );
export const notDone = () => end('OK, not marked done.\nIf something went wrong, dial again and choose 4.');
export const paidQuestion = (code: string, wrongKey = false) =>
  con(`${oops(wrongKey)}${code} is marked done.\nWere you paid?\n1. Yes\n2. No`);
export const paidYes = () => end('Thank you.\nPayment confirmed.');
export const paidNoDisputed = () => end('Recorded as not paid.\nThe poster said they paid, so WERK will review this and SMS you.');
export const paidNoLate = () => end('Recorded as not paid yet.\nIf it stays unpaid, dial again and choose 4.');
export const onHold = () => end('This job is on hold while a reported problem is reviewed.');

export const reportType = (code: string, wrongKey = false) =>
  con(`${oops(wrongKey)}What went wrong with ${code}?\n1. Poster did not come\n2. I was not paid\n3. I felt unsafe\n4. Something else\n0. Back`);
export const reported = (code: string) => end(`Report sent for ${code}.\nWERK will review it and SMS you.`);

// ── my account ──
export const noAccount = () => end('You have no WERK account yet.\nDial again, choose 1 and apply for a job. We make one for you.');
export function account(u: { name: string | null; area: string | null; tier: string; jobsDone: number }) {
  const tier = u.tier === 'id_verified' ? 'ID verified' : u.tier === 'id_submitted' ? 'ID in review' : 'Phone verified';
  return end(
    squeeze([u.name ?? 'No name yet', u.area ?? 'No area yet'], ([name, area]) =>
      `My account\n${name}\n${area}\n${tier}\nJobs done: ${u.jobsDone}`,
    ),
  );
}
export const confirmRegistration = (name: string | null, area: string | null, wrongKey = false) =>
  con(
    squeeze([name ?? '-', area ?? '-'], ([n, a]) =>
      `${oops(wrongKey)}An agent registered you for WERK as ${n}, ${a}.\nIs this you, and do you agree?\n1. Yes\n2. No, remove me`,
    ),
  );
export const registrationConfirmed = () => end('Thank you.\nYour WERK account is active. Dial again to find work.');
export const registrationRemoved = () => end('Removed.\nYour number will not be used by WERK.');

// ── errors ──
export const unavailable = () => end('WERK is busy. Please try again in a few minutes.');
export const refused = (message: string) => end(clip(message, 150));

// ── first-time USSD users (account made on first apply, name asked later) ──
export const appliedAddName = (code: string) =>
  end(`Applied to ${code}.\nWe will SMS you when the poster replies.\nTo add your name, dial again and choose 5.`);
export const askName = () => con('Enter your name so posters know who is coming:');
export const nameSaved = () => end('Thank you.\nYour name is saved.');
