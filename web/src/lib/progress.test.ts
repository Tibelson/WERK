import { describe, it, expect } from 'vitest';
import type { Schemas } from './api/client';
import { agreementStatus, agreementSteps, timeline, type AgreementProgress } from './progress';

const NOW = new Date('2026-12-12T12:00:00Z');
const EARLIER = '2026-12-12T09:00:00Z';
const LATER = '2026-12-12T10:30:00Z';

/** Starts tomorrow and lasts 8 hours unless the test says otherwise. */
function agreement(
  completion?: Schemas['Completion'],
  over: Partial<AgreementProgress> = {},
): AgreementProgress {
  return {
    accepted_at: '2026-12-10T08:00:00Z',
    starts_at: '2026-12-13T12:00:00Z',
    duration_minutes: 480,
    completion,
    ...over,
  };
}

const bothDone: Schemas['Completion'] = {
  worker_confirmed_at: EARLIER,
  poster_confirmed_at: LATER,
  is_complete: true,
};

const states = (a: AgreementProgress) => agreementSteps(a, 'poster').map((s) => s.state);

describe('agreementSteps', () => {
  it('starts with the work still to do, even before the server has a completion row', () => {
    const steps = agreementSteps(agreement(undefined), 'poster');
    expect(steps).toEqual([
      { title: 'Accepted', state: 'done', at: '2026-12-10T08:00:00Z' },
      { title: 'Work done', state: 'current' },
      { title: 'Paid', state: 'todo' },
    ]);
    expect(states(agreement({ worker_confirmed_at: null, poster_confirmed_at: null }))).toEqual([
      'done',
      'current',
      'todo',
    ]);
  });

  it('says who has confirmed, from the point of view of the person reading', () => {
    const mine = agreement({ poster_confirmed_at: EARLIER });
    expect(agreementSteps(mine, 'poster')[1]).toEqual({
      title: 'Work done',
      state: 'current',
      detail: 'You confirmed',
    });
    expect(agreementSteps(mine, 'worker')[1]?.detail).toBe('Poster confirmed');

    const theirs = agreement({ worker_confirmed_at: EARLIER });
    expect(agreementSteps(theirs, 'poster')[1]?.detail).toBe('Worker confirmed');
    expect(agreementSteps(theirs, 'worker')[1]?.detail).toBe('You confirmed');
  });

  it('finishes the work at the later of the two confirmations', () => {
    expect(agreementSteps(agreement(bothDone), 'poster')).toEqual([
      { title: 'Accepted', state: 'done', at: '2026-12-10T08:00:00Z' },
      { title: 'Work done', state: 'done', at: LATER },
      { title: 'Paid', state: 'current' },
    ]);
  });

  it('counts two confirmations as done when is_complete is missing', () => {
    const a = agreement({ worker_confirmed_at: LATER, poster_confirmed_at: EARLIER });
    expect(states(a)).toEqual(['done', 'done', 'current']);
    expect(agreementSteps(a, 'poster')[1]?.at).toBe(LATER);
  });

  it('trusts is_complete when the dates are missing, and invents no date', () => {
    const [, work] = agreementSteps(agreement({ is_complete: true }), 'poster');
    expect(work).toEqual({ title: 'Work done', state: 'done' });
  });

  it('treats "marked paid" as a claim: only the worker finishes the pay step', () => {
    const claimed = agreement({ ...bothDone, poster_marked_paid_at: LATER });
    expect(agreementSteps(claimed, 'poster')[2]).toEqual({
      title: 'Paid',
      state: 'current',
      detail: 'Marked paid',
    });
    const received = agreement({
      ...bothDone,
      poster_marked_paid_at: LATER,
      worker_confirmed_paid_at: '2026-12-12T11:00:00Z',
    });
    expect(agreementSteps(received, 'poster')[2]).toEqual({
      title: 'Paid',
      state: 'done',
      at: '2026-12-12T11:00:00Z',
    });
    expect(states(received)).toEqual(['done', 'done', 'done']);
  });

  it.each<[string, Schemas['Completion']]>([
    ['paid was marked before the work was confirmed', { poster_marked_paid_at: EARLIER }],
    ['the worker was paid before the work was confirmed', { worker_confirmed_paid_at: EARLIER }],
    ['one side confirmed and paid', { poster_confirmed_at: EARLIER, poster_marked_paid_at: LATER }],
  ])('has one front edge when %s', (_, completion) => {
    const steps = agreementSteps(agreement(completion), 'poster');
    expect(steps.map((s) => s.state)).toEqual(['done', 'current', 'todo']);
    expect(steps[2]).toEqual({ title: 'Paid', state: 'todo' });
  });
});

describe('agreementStatus', () => {
  const read = (a: AgreementProgress, viewer: 'worker' | 'poster' = 'poster') =>
    agreementStatus(a, viewer, NOW);
  const started = { starts_at: '2026-12-12T10:00:00Z' };
  const over = { starts_at: '2026-12-12T01:00:00Z' };

  it('1. an open report comes before everything else', () => {
    const held = agreement({
      ...bothDone,
      worker_confirmed_paid_at: LATER,
      has_open_report: true,
    });
    expect(read(held)).toEqual({ text: 'On hold', tone: 'warn' });
    expect(read(held, 'worker')).toEqual({ text: 'On hold', tone: 'warn' });
  });

  it('2. done and paid is completed', () => {
    const paid = agreement({
      ...bothDone,
      poster_marked_paid_at: LATER,
      worker_confirmed_paid_at: LATER,
    });
    expect(read(paid)).toEqual({ text: 'Completed', tone: 'ok' });
    expect(read(paid, 'worker')).toEqual({ text: 'Completed', tone: 'ok' });
  });

  it('3. marked paid waits on the worker', () => {
    const claimed = agreement({ ...bothDone, poster_marked_paid_at: LATER });
    expect(read(claimed)).toEqual({ text: 'Marked paid', tone: 'info' });
    expect(read(claimed, 'worker')).toEqual({ text: 'Confirm you were paid', tone: 'warn' });
  });

  it('4. done but not paid waits on the poster', () => {
    expect(read(agreement(bothDone))).toEqual({ text: 'Mark as paid', tone: 'warn' });
    expect(read(agreement(bothDone), 'worker')).toEqual({ text: 'Awaiting payment', tone: 'info' });
  });

  it('5. my own confirmation waits on the other side, even after the planned end', () => {
    expect(read(agreement({ poster_confirmed_at: EARLIER }, over))).toEqual({
      text: 'Waiting for worker',
      tone: 'info',
    });
    expect(read(agreement({ worker_confirmed_at: EARLIER }, over), 'worker')).toEqual({
      text: 'Waiting for poster',
      tone: 'info',
    });
  });

  it('6. asks me to confirm once the other side has, or the planned end has passed', () => {
    const ask = { text: "Confirm it's done", tone: 'warn' };
    expect(read(agreement({ worker_confirmed_at: EARLIER }))).toEqual(ask);
    expect(read(agreement({ poster_confirmed_at: EARLIER }), 'worker')).toEqual(ask);
    expect(read(agreement(undefined, over))).toEqual(ask);
    // Ends exactly now.
    expect(read(agreement(undefined, { starts_at: '2026-12-12T04:00:00Z' }))).toEqual(ask);
  });

  it('7. otherwise it is upcoming, then in progress from the start time', () => {
    expect(read(agreement())).toEqual({ text: 'Upcoming', tone: 'info' });
    expect(read(agreement(undefined, started))).toEqual({ text: 'In progress', tone: 'info' });
    expect(read(agreement(undefined, { starts_at: NOW.toISOString() })).text).toBe('In progress');
  });

  it('allows a day when no length was planned, rather than guessing it is over', () => {
    const open = { starts_at: '2026-12-11T13:00:00Z', duration_minutes: undefined };
    expect(read(agreement(undefined, open)).text).toBe('In progress');
    expect(
      read(agreement(undefined, { ...open, starts_at: '2026-12-11T12:00:00Z' })).text,
    ).toBe("Confirm it's done");
  });

  it('agrees with the tracker about what counts as done', () => {
    const a = agreement({ worker_confirmed_at: EARLIER, poster_confirmed_at: LATER });
    expect(read(a).text).toBe('Mark as paid');
    expect(states(a)[1]).toBe('done');
  });
});

describe('timeline', () => {
  const all: Schemas['Completion'] = {
    worker_confirmed_at: '2026-12-12T09:00:00Z',
    poster_confirmed_at: '2026-12-12T10:00:00Z',
    poster_marked_paid_at: '2026-12-12T08:00:00Z',
    worker_confirmed_paid_at: '2026-12-12T11:00:00Z',
  };

  it('starts at the acceptance and invents nothing after it', () => {
    expect(timeline(agreement(undefined), 'poster')).toEqual([
      { at: '2026-12-10T08:00:00Z', text: 'You accepted the worker. The terms are fixed.' },
    ]);
  });

  it('puts events in time order and speaks to the poster', () => {
    expect(timeline(agreement(all), 'poster').map((e) => e.text)).toEqual([
      'You accepted the worker. The terms are fixed.',
      'You marked the job as paid.',
      'The worker confirmed the work is done.',
      'You confirmed the work is done.',
      'The worker confirmed the payment arrived.',
    ]);
  });

  it('speaks to the worker', () => {
    expect(timeline(agreement(all), 'worker').map((e) => e.text)).toEqual([
      'The poster accepted you. The terms are fixed.',
      'The poster marked the job as paid.',
      'You confirmed the work is done.',
      'The poster confirmed the work is done.',
      'You confirmed the payment arrived.',
    ]);
  });
});
