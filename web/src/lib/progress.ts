/**
 * Where an agreement stands, worked out from what the server sent. Pure, so
 * the tracker, the status chip and the timeline can never tell different
 * stories. The Android and iPhone apps follow the same rules.
 */

import type { Schemas } from './api/client';

/** The parts of an agreement the rules below need. */
export type AgreementProgress = Pick<
  Schemas['Agreement'],
  'accepted_at' | 'starts_at' | 'duration_minutes' | 'completion'
>;

/** Which side of the agreement is reading. */
export type Side = 'worker' | 'poster';

export type StepState = 'done' | 'current' | 'todo';

export interface Step {
  title: string;
  state: StepState;
  /** When it finished (ISO). Only on finished steps, and only if known. */
  at?: string;
  /** What the current step waits for. */
  detail?: string;
}

/** `tone` is a `BadgeTone`: 'warn' means it needs someone, 'info' that it doesn't. */
export interface Status {
  text: string;
  tone: 'ok' | 'warn' | 'info';
}

export interface TimelineEvent {
  at: string;
  text: string;
}

/** With no planned length, allow a day before saying the work should be over. */
const DEFAULT_MINUTES = 24 * 60;

function workIsDone(c: Schemas['Completion'] | undefined): boolean {
  return !!c?.is_complete || (!!c?.worker_confirmed_at && !!c.poster_confirmed_at);
}

/** The later of the dates that are known. */
function latest(...dates: (string | null | undefined)[]): string | undefined {
  return dates
    .filter((d): d is string => !!d)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
}

/**
 * Accepted, Work done, Paid. The first step that isn't finished is `current`
 * and everything after it is `todo`, even when a later fact is already known:
 * pay marked before the work is confirmed doesn't put the job at "Paid".
 */
export function agreementSteps(agreement: AgreementProgress, viewer: Side): Step[] {
  const c = agreement.completion;
  const accepted: Step = { title: 'Accepted', state: 'done', at: agreement.accepted_at };

  if (!workIsDone(c)) {
    const confirmed: Side | null = c?.worker_confirmed_at
      ? 'worker'
      : c?.poster_confirmed_at
        ? 'poster'
        : null;
    const who = confirmed === viewer ? 'You' : confirmed === 'worker' ? 'Worker' : 'Poster';
    return [
      accepted,
      {
        title: 'Work done',
        state: 'current',
        ...(confirmed ? { detail: `${who} confirmed` } : {}),
      },
      { title: 'Paid', state: 'todo' },
    ];
  }

  const at = latest(c?.worker_confirmed_at, c?.poster_confirmed_at);
  const work: Step = { title: 'Work done', state: 'done', ...(at ? { at } : {}) };
  if (c?.worker_confirmed_paid_at) {
    return [accepted, work, { title: 'Paid', state: 'done', at: c.worker_confirmed_paid_at }];
  }
  return [
    accepted,
    work,
    {
      title: 'Paid',
      state: 'current',
      // The poster's word only. The worker's confirmation finishes the step.
      ...(c?.poster_marked_paid_at ? { detail: 'Marked paid' } : {}),
    },
  ];
}

/** The status chip. The first rule that matches wins. */
export function agreementStatus(
  agreement: AgreementProgress,
  viewer: Side,
  now: Date = new Date(),
): Status {
  const c = agreement.completion;
  const isWorker = viewer === 'worker';

  if (c?.has_open_report) return { text: 'On hold', tone: 'warn' };

  if (workIsDone(c)) {
    if (c?.worker_confirmed_paid_at) return { text: 'Completed', tone: 'ok' };
    if (c?.poster_marked_paid_at) {
      return isWorker
        ? { text: 'Confirm you were paid', tone: 'warn' }
        : { text: 'Marked paid', tone: 'info' };
    }
    return isWorker
      ? { text: 'Awaiting payment', tone: 'info' }
      : { text: 'Mark as paid', tone: 'warn' };
  }

  const mine = isWorker ? c?.worker_confirmed_at : c?.poster_confirmed_at;
  const theirs = isWorker ? c?.poster_confirmed_at : c?.worker_confirmed_at;
  if (mine) {
    return { text: isWorker ? 'Waiting for poster' : 'Waiting for worker', tone: 'info' };
  }

  const start = Date.parse(agreement.starts_at);
  const end = start + (agreement.duration_minutes ?? DEFAULT_MINUTES) * 60_000;
  if (theirs || now.getTime() >= end) return { text: "Confirm it's done", tone: 'warn' };
  return { text: now.getTime() < start ? 'Upcoming' : 'In progress', tone: 'info' };
}

/** What has happened so far, oldest first, worded for the person reading. */
export function timeline(agreement: AgreementProgress, viewer: Side): TimelineEvent[] {
  const c = agreement.completion;
  const isWorker = viewer === 'worker';
  const worker = isWorker ? 'You' : 'The worker';
  const poster = isWorker ? 'The poster' : 'You';

  const events: { at: string | null | undefined; text: string }[] = [
    {
      at: agreement.accepted_at,
      text: isWorker
        ? 'The poster accepted you. The terms are fixed.'
        : 'You accepted the worker. The terms are fixed.',
    },
    { at: c?.worker_confirmed_at, text: `${worker} confirmed the work is done.` },
    { at: c?.poster_confirmed_at, text: `${poster} confirmed the work is done.` },
    { at: c?.poster_marked_paid_at, text: `${poster} marked the job as paid.` },
    { at: c?.worker_confirmed_paid_at, text: `${worker} confirmed the payment arrived.` },
  ];
  return events
    .filter((e): e is TimelineEvent => !!e.at)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
