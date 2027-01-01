import { describe, it, expect } from 'vitest';
import * as screen from '../screens/menus.ts';
import { readKeys, normalisePhone } from '../router.ts';

/**
 * Mandatory test 4 (rules/testing.md): every USSD screen is at most 160
 * characters. Rendered with worst-case data — the longest titles, areas,
 * names and amounts the database allows — not friendly samples.
 */
const LONG = 'x'.repeat(200);
const job = {
  short_code: 'J999999',
  title: LONG,
  pay_amount_pesewas: 99_999_999,
  pay_unit: 'shift',
  starts_at: new Date('2026-12-12T09:00:00Z'),
  area: LONG,
  landmark: LONG,
  duration_minutes: 720,
  slots_remaining: 99,
};
const agreement = { short_code: 'J999999', job_title: LONG, starts_at: new Date() };

const all: [string, string][] = [
  ['main', screen.main()],
  ['main, wrong key', screen.main(true)],
  ['chooseArea', screen.chooseArea()],
  ['chooseArea, wrong key', screen.chooseArea(true)],
  ['jobList full', screen.jobList([job, job, job], true)],
  ['jobList full, wrong key', screen.jobList([job, job, job], true, true)],
  ['jobList empty', screen.jobList([], false)],
  ['job', screen.job(job)],
  ['job, wrong key', screen.job(job, true)],
  ['notOnList', screen.notOnList()],
  ['notOnList, code', screen.notOnList('J999999')],
  ['job no landmark', screen.job({ ...job, landmark: null, duration_minutes: null })],
  ['jobNotFound', screen.jobNotFound(LONG)],
  ['applied', screen.applied('J999999')],
  ['appliedAddName', screen.appliedAddName('J999999')],
  ['detailsSent', screen.detailsSent('J999999')],
  ['myApplications', screen.myApplications([1, 2, 3].map(() => ({ short_code: 'J999999', title: LONG, status: 'withdrawn' })))],
  ['myApplications empty', screen.myApplications([])],
  ['chooseAgreement', screen.chooseAgreement('Which job has the problem?', [agreement, agreement, agreement])],
  ['chooseAgreement, wrong key', screen.chooseAgreement('Which job has the problem?', [agreement, agreement, agreement], true)],
  ['chooseAgreement empty', screen.chooseAgreement('x', [])],
  ['doneQuestion', screen.doneQuestion(agreement)],
  ['doneQuestion, wrong key', screen.doneQuestion(agreement, true)],
  ['notDone', screen.notDone()],
  ['paidQuestion', screen.paidQuestion('J999999')],
  ['paidQuestion, wrong key', screen.paidQuestion('J999999', true)],
  ['paidYes', screen.paidYes()],
  ['paidNoDisputed', screen.paidNoDisputed()],
  ['paidNoLate', screen.paidNoLate()],
  ['onHold', screen.onHold()],
  ['reportType', screen.reportType('J999999')],
  ['reportType, wrong key', screen.reportType('J999999', true)],
  ['reported', screen.reported('J999999')],
  ['noAccount', screen.noAccount()],
  ['account', screen.account({ name: LONG, area: LONG, tier: 'id_submitted', jobsDone: 99999 })],
  ['confirmRegistration', screen.confirmRegistration(LONG, LONG)],
  ['confirmRegistration, wrong key', screen.confirmRegistration(LONG, LONG, true)],
  ['registrationConfirmed', screen.registrationConfirmed()],
  ['registrationRemoved', screen.registrationRemoved()],
  ['askName', screen.askName()],
  ['nameSaved', screen.nameSaved()],
  ['unavailable', screen.unavailable()],
  ['refused', screen.refused(LONG)],
];

describe('USSD screens', () => {
  it.each(all)('%s fits in 160 characters and starts with CON or END', (_name, text) => {
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toMatch(/^(CON|END) /);
  });

  // `fit` cuts an over-long screen at 160, which would drop the last options.
  // Long titles must give way instead.
  it.each(all.filter(([, text]) => /\n(1|999999)\. /.test(text)))('%s keeps every option whole', (_name, text) => {
    expect(text).toMatch(/\n(0\. Back|2\. No[^\n]*|Or type a job code[^\n]*)$/);
  });

  it('keeps the main menu numbers that SMS reminders refer to', () => {
    expect(screen.main()).toMatch(/3\. Confirm job done/);
    expect(screen.main()).toMatch(/5\. My account/);
  });

  it('lists jobs with whole titles when they fit', () => {
    const jobs = [
      { ...job, short_code: 'J7895', title: 'Chair and canopy setup', pay_amount_pesewas: 5000, pay_unit: 'task' },
      { ...job, short_code: 'J4981', title: 'Wedding usher', pay_amount_pesewas: 10_050 },
    ];
    expect(screen.jobList(jobs, true)).toBe(
      'CON Type the job number:\n7895. Chair and canopy setup\nSat, GHS50/task\n4981. Wedding usher\nSat, GHS100.50/shift\n9. More\n0. Back',
    );
  });

  it('shows a job with its date, length and places left', () => {
    const one = { ...job, short_code: 'J7895', title: 'Chair and canopy setup', area: 'Ayeduase', landmark: null, pay_amount_pesewas: 5000, pay_unit: 'task', duration_minutes: 90, slots_remaining: 1 };
    expect(screen.job(one)).toBe(
      'CON J7895 Chair and canopy setup\nAyeduase\nSat 12 Dec 09:00, 1h 30m\nGHS50/task, 1 place left\n1. Apply\n2. Get details by SMS\n0. Back',
    );
    expect(screen.job({ ...one, duration_minutes: 180, slots_remaining: 3 })).toMatch(/09:00, 3 hours\n.*3 places left/);
  });

  it('says where an application stands in the same words as the apps', () => {
    const row = (status: string) => screen.myApplications([{ short_code: 'J5126', title: 'Market delivery', status }]);
    expect(row('pending')).toBe('END My applications\nJ5126 Market delivery: Applied');
    expect(row('accepted')).toMatch(/: Accepted$/);
    expect(row('rejected')).toMatch(/: Not selected$/);
  });

  it('the job-details SMS fits one 160-character SMS', () => {
    expect(`WERK: ${screen.jobDetailsSms({ ...job, title: 'Weekend waiter', area: 'Adum', landmark: 'Behind Adum post office' })}`.length).toBeLessThanOrEqual(160);
  });

  it('treats 0 as Back', () => {
    expect(readKeys('').path).toEqual([]);
    expect(readKeys('1*2*0*3').path).toEqual(['1', '3']);
    expect(readKeys('1*0*0').path).toEqual([]);
  });

  it('skips keys the screen did not offer, and flags only the latest', () => {
    expect(readKeys('7')).toEqual({ path: [], wrongKey: true });
    expect(readKeys('7*1')).toEqual({ path: ['1'], wrongKey: false });
    expect(readKeys('1*8*2*9*7*4821*5*2').path).toEqual(['1', '2', '9', '4821', '2']);
    // A list position is not a choice: it could mean another job by now.
    expect(readKeys('1*2*1')).toEqual({ path: ['1', '2'], wrongKey: true });
    expect(readKeys('3*1')).toEqual({ path: ['3'], wrongKey: true });
    expect(readKeys('J4821*9*1').path).toEqual(['J4821', '1']);
    expect(readKeys('4821*9*1').path).toEqual(['4821', '1']);
    expect(readKeys('5*Ama 7').path).toEqual(['5', 'Ama 7']);
  });

  it('normalises Ghana numbers and refuses others', () => {
    expect(normalisePhone('+233241234567')).toBe('+233241234567');
    expect(normalisePhone('233241234567')).toBe('+233241234567');
    expect(normalisePhone('0241234567')).toBe('+233241234567');
    expect(normalisePhone('+2348012345678')).toBeNull();
  });
});
