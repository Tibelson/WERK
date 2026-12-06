'use client';

import { useActionState } from 'react';
import { confirmDone, markPaid, type AgreementActionState } from './actions';

/**
 * The two things a poster does after the work: confirm it happened, and record
 * that they paid. Both are separate, deliberate actions — never one button,
 * because "done" and "paid" are different facts and a dispute turns on which
 * one is missing.
 */
export function AgreementActions({
  agreementId,
  alreadyConfirmed,
  alreadyMarkedPaid,
  blockedByReport,
}: {
  agreementId: string;
  alreadyConfirmed: boolean;
  alreadyMarkedPaid: boolean;
  blockedByReport: boolean;
}) {
  const [doneState, doneAction, donePending] = useActionState<AgreementActionState, FormData>(
    confirmDone,
    {},
  );
  const [paidState, paidAction, paidPending] = useActionState<AgreementActionState, FormData>(
    markPaid,
    {},
  );

  if (blockedByReport) {
    return (
      <div
        role="status"
        className="rounded-md border border-warn-700/30 bg-warn-50 px-4 py-3 text-sm text-warn-700"
      >
        <p className="font-medium">On hold</p>
        <p className="mt-1">
          A problem was reported on this job. Confirming and payment are paused until it has been
          reviewed.
        </p>
      </div>
    );
  }

  const message = doneState.error ?? paidState.error ?? doneState.ok ?? paidState.ok;
  const isError = !!(doneState.error ?? paidState.error);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <form action={doneAction}>
          <input type="hidden" name="agreement_id" value={agreementId} />
          <button
            type="submit"
            disabled={donePending || alreadyConfirmed}
            className="rounded-md bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {alreadyConfirmed
              ? 'You confirmed the work'
              : donePending
                ? 'Recording…'
                : 'Confirm the work is done'}
          </button>
        </form>

        <form action={paidAction}>
          <input type="hidden" name="agreement_id" value={agreementId} />
          <button
            type="submit"
            disabled={paidPending || alreadyMarkedPaid}
            className="rounded-md border border-brand-600 px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60"
          >
            {alreadyMarkedPaid
              ? 'You marked this paid'
              : paidPending
                ? 'Recording…'
                : 'I have paid the worker'}
          </button>
        </form>
      </div>

      {message ? (
        <p
          role={isError ? 'alert' : 'status'}
          className={`text-sm ${isError ? 'text-danger-700' : 'text-ok-700'}`}
        >
          {message}
        </p>
      ) : null}

      <p className="text-xs text-gray-500">
        WERK keeps a record of the agreed pay. It does not hold or transfer money — pay the worker
        directly in cash or mobile money.
      </p>
    </div>
  );
}
