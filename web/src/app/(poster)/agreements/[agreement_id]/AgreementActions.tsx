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
      <p
        role="status"
        className="rounded-card bg-pending-soft px-4 py-3.5 text-sm font-medium text-pending"
      >
        Confirming and payment are paused until the report has been reviewed.
      </p>
    );
  }

  const message = doneState.error ?? paidState.error ?? doneState.ok ?? paidState.ok;
  const isError = !!(doneState.error ?? paidState.error);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <form action={doneAction} className="w-full sm:w-auto">
          <input type="hidden" name="agreement_id" value={agreementId} />
          <button
            type="submit"
            disabled={donePending || alreadyConfirmed}
            className="btn-primary"
          >
            {alreadyConfirmed
              ? 'You confirmed the work'
              : donePending
                ? 'Recording…'
                : 'Confirm job done'}
          </button>
        </form>

        <form action={paidAction} className="w-full sm:w-auto">
          <input type="hidden" name="agreement_id" value={agreementId} />
          <button
            type="submit"
            disabled={paidPending || alreadyMarkedPaid}
            // The ink button is the next thing to do: first the work, then the pay.
            className={alreadyConfirmed ? 'btn-primary' : 'btn-secondary w-full sm:w-auto'}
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
          className={`text-sm font-medium ${isError ? 'text-danger' : 'text-ok'}`}
        >
          {message}
        </p>
      ) : null}

      <p className="text-sm text-muted">
        WERK keeps a record of the agreed pay. It does not hold or transfer money — pay the worker
        directly in cash or mobile money.
      </p>
    </div>
  );
}
