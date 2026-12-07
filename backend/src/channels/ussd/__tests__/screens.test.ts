import { describe, it, expect } from 'vitest';
import * as screen from '../screens/menus.ts';
import { steps, normalisePhone } from '../router.ts';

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
  ['invalid', screen.invalid()],
  ['chooseArea', screen.chooseArea()],
  ['jobList full', screen.jobList([job, job, job], true)],
  ['jobList empty', screen.jobList([], false)],
  ['job', screen.job(job)],
  ['job no landmark', screen.job({ ...job, landmark: null, duration_minutes: null })],
  ['jobNotFound', screen.jobNotFound(LONG)],
  ['applied', screen.applied('J999999')],
  ['appliedAddName', screen.appliedAddName('J999999')],
  ['detailsSent', screen.detailsSent('J999999')],
  ['myApplications', screen.myApplications([1, 2, 3].map(() => ({ short_code: 'J999999', title: LONG, status: 'withdrawn' })))],
  ['myApplications empty', screen.myApplications([])],
  ['chooseAgreement', screen.chooseAgreement('Confirm which job?', [agreement, agreement, agreement])],
  ['chooseAgreement empty', screen.chooseAgreement('x', [])],
  ['doneQuestion', screen.doneQuestion('J999999')],
  ['notDone', screen.notDone()],
  ['paidQuestion', screen.paidQuestion('J999999')],
  ['paidYes', screen.paidYes()],
  ['paidNoDisputed', screen.paidNoDisputed()],
  ['paidNoLate', screen.paidNoLate()],
  ['onHold', screen.onHold()],
  ['reportType', screen.reportType('J999999')],
  ['reported', screen.reported('J999999')],
  ['noAccount', screen.noAccount()],
  ['account', screen.account({ name: LONG, area: LONG, tier: 'id_submitted', jobsDone: 99999 })],
  ['confirmRegistration', screen.confirmRegistration(LONG, LONG)],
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

  it('numbers every option on menus', () => {
    expect(screen.main()).toMatch(/1\. Find work[\s\S]*5\. My account/);
    expect(screen.jobList([job, job, job], true)).toMatch(/9\.More 0\.Back$/);
  });

  it('the job-details SMS fits one 160-character SMS', () => {
    expect(`WERK: ${screen.jobDetailsSms({ ...job, title: 'Weekend waiter', area: 'Adum', landmark: 'Behind Adum post office' })}`.length).toBeLessThanOrEqual(160);
  });

  it('treats 0 as Back', () => {
    expect(steps('')).toEqual([]);
    expect(steps('1*2*0*3')).toEqual(['1', '3']);
    expect(steps('1*0*0')).toEqual([]);
  });

  it('normalises Ghana numbers and refuses others', () => {
    expect(normalisePhone('+233241234567')).toBe('+233241234567');
    expect(normalisePhone('233241234567')).toBe('+233241234567');
    expect(normalisePhone('0241234567')).toBe('+233241234567');
    expect(normalisePhone('+2348012345678')).toBeNull();
  });
});
