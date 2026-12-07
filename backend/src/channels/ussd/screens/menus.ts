import { con, end, ghs, when, clip } from './format.ts';

/**
 * Every USSD screen WERK shows, as pure functions of the data they display.
 * The menu tree is in docs/architecture.md §7; each flow is at most 5 screens
 * from dialing to END. Strings are checked against 160 characters by
 * `__tests__/screens.test.ts` and by the ussd-length hook.
 */

export type JobLine = { short_code: string; title: string; pay_amount_pesewas: number | string; pay_unit: string; starts_at: Date | string };
export type JobView = JobLine & { area: string; landmark: string | null; duration_minutes: number | null; slots_remaining: number };
export type AgreementLine = { short_code: string; job_title: string; starts_at: Date | string };

// ── main ──
export const main = (notice?: string) =>
  con(
    `${notice ? `${notice}\n` : ''}WERK\n1. Find work\n2. My applications\n3. Confirm job done\n4. Report a problem\n5. My account\nOr enter a job code`,
  );

// ── find work ──
export const AREAS = [
  { label: 'Adum', value: 'Adum' },
  { label: 'KNUST/Ayeduase', value: 'Ayeduase' },
  { label: 'Suame', value: 'Suame' },
  { label: 'Kejetia', value: 'Kejetia' },
  { label: 'Any area', value: null },
] as const;

export const chooseArea = () =>
  con(`Choose area:\n${AREAS.map((a, i) => `${i + 1}. ${a.label}`).join('\n')}\n0. Back`);

const hours = (j: { duration_minutes: number | null }) =>
  j.duration_minutes ? `, ${Math.round(j.duration_minutes / 60)}h` : '';

const line = (j: JobLine) =>
  `${j.short_code} ${clip(j.title, 12)} ${when(j.starts_at).split(' ')[0]} ${ghs(j.pay_amount_pesewas)}/${j.pay_unit}`;

export function jobList(jobs: JobLine[], hasMore: boolean) {
  if (jobs.length === 0) return end('No open jobs there right now. Dial again later or try another area.');
  const rows = jobs.map((j, i) => `${i + 1}.${line(j)}`).join('\n');
  return con(`${rows}\n${hasMore ? '9.More ' : ''}0.Back`);
}

export function job(j: JobView) {
  const where = j.landmark ? `${j.area}, ${j.landmark}` : j.area;
  return con(
    `${j.short_code} ${clip(j.title, 24)}\n${clip(where, 34)}\n${when(j.starts_at)}${hours(j)}\n${ghs(j.pay_amount_pesewas)}/${j.pay_unit}, ${j.slots_remaining} left\n1. Apply\n2. Details by SMS\n0. Back`,
  );
}

export const jobNotFound = (code: string) => end(`No open job with code ${clip(code, 8)}. Check the code and dial again.`);
export const applied = (code: string) => end(`Applied to ${code}. We will SMS you when the poster replies.`);
export const detailsSent = (code: string) => end(`Details of ${code} sent by SMS.`);
export const jobDetailsSms = (j: JobView) =>
  `${j.short_code} ${j.title}. ${j.area}${j.landmark ? `, ${j.landmark}` : ''}. ${when(j.starts_at)}${hours(j)}. ${ghs(j.pay_amount_pesewas)}/${j.pay_unit}. Apply: dial and enter ${j.short_code}.`;

// ── my applications ──
export function myApplications(rows: { short_code: string; title: string; status: string }[]) {
  if (rows.length === 0) return end('You have no applications yet. Choose 1 to find work.');
  return end(rows.map((r) => `${r.short_code} ${clip(r.title, 16)}: ${r.status}`).join('\n'));
}

// ── agreements (confirm / report) ──
export function chooseAgreement(title: string, rows: AgreementLine[]) {
  if (rows.length === 0) return end('You have no accepted jobs to choose from.');
  const list = rows.map((a, i) => `${i + 1}.${a.short_code} ${clip(a.job_title, 16)} ${when(a.starts_at).split(' ')[0]}`).join('\n');
  return con(`${title}\n${list}\n0.Back`);
}

export const doneQuestion = (code: string) => con(`Did you finish ${code}?\n1. Yes, done\n2. Not done\n0. Back`);
export const notDone = () => end('OK, not marked done. If something went wrong, dial again and choose 4.');
export const paidQuestion = (code: string) => con(`Marked done. Were you paid for ${code}?\n1. Yes\n2. No`);
export const paidYes = () => end('Thank you. Payment confirmed.');
export const paidNoDisputed = () => end('Recorded. The poster said they paid, so WERK will review this. We will SMS you.');
export const paidNoLate = () => end('Recorded as not paid yet. If it stays unpaid, dial again and choose 4.');
export const onHold = () => end('This job is on hold while a reported problem is reviewed.');

export const reportType = (code: string) =>
  con(`Problem with ${code}:\n1. Worker or poster did not come\n2. Not paid\n3. Unsafe\n4. Other\n0. Back`);
export const reported = (code: string) => end(`Report sent for ${code}. WERK will review it and SMS you.`);

// ── my account ──
export const noAccount = () => end('You have no WERK account yet. Find work and apply, and one is made for you.');
export function account(u: { name: string | null; area: string | null; tier: string; jobsDone: number }) {
  const tier = u.tier === 'id_verified' ? 'ID verified' : u.tier === 'id_submitted' ? 'ID in review' : 'Phone only';
  return end(`WERK account\n${clip(u.name ?? 'No name yet', 30)}, ${clip(u.area ?? 'no area', 20)}\n${tier}\nJobs done: ${u.jobsDone}`);
}
export const confirmRegistration = (name: string | null, area: string | null) =>
  con(`An agent registered you for WERK as ${clip(name ?? '-', 24)}, ${clip(area ?? '-', 20)}.\nIs this you, and do you agree?\n1. Yes\n2. No, remove me`);
export const registrationConfirmed = () => end('Thank you. Your WERK account is active. Dial again to find work.');
export const registrationRemoved = () => end('Removed. Your number will not be used by WERK.');

// ── errors ──
export const invalid = () => main('Invalid choice.');
export const unavailable = () => end('WERK is busy. Please try again in a few minutes.');
export const refused = (message: string) => end(clip(message, 150));

// ── first-time USSD users (account made on first apply, name asked later) ──
export const appliedAddName = (code: string) =>
  end(`Applied to ${code}. We will SMS you when the poster replies. To add your name, dial again and choose 5.`);
export const askName = () => con('Enter your name so posters know who is coming:');
export const nameSaved = () => end('Thank you. Your name is saved.');
