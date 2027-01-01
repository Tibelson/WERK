'use client';

import { useActionState } from 'react';
import { FieldError } from '@/components/ui/Form';
import { rateWorker, type RatingState } from './actions';

const LABELS = ['Poor', 'Below what was agreed', 'Okay', 'Good', 'Excellent'];

/**
 * Rate the worker, once both sides have confirmed the work.
 *
 * Stars are real radio buttons in a fieldset, so they are reachable with the
 * arrow keys and each one is read out with its meaning, not just "star".
 */
export function RatingForm({
  agreementId,
  idempotencyKey,
}: {
  agreementId: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<RatingState, FormData>(rateWorker, {});

  if (state.ok) {
    return (
      <p role="status" className="text-sm font-medium text-ok">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="card space-y-4 p-4">
      <input type="hidden" name="agreement_id" value={agreementId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />

      <fieldset aria-describedby={state.field === 'stars' ? 'stars-error' : undefined}>
        <legend className="text-sm font-medium text-ink">How did the worker do?</legend>
        <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-2">
          {LABELS.map((label, i) => {
            const n = i + 1;
            return (
              <label
                key={n}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-input border border-field bg-page p-2 tabular-nums text-ink has-[:checked]:border-2 has-[:checked]:border-ink has-[:checked]:font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
              >
                <input type="radio" name="stars" value={n} required className="sr-only" />
                <span aria-hidden="true">
                  {n} <span className="text-copper">★</span>
                </span>
                <span className="sr-only">
                  {n} {n === 1 ? 'star' : 'stars'}: {label}
                </span>
              </label>
            );
          })}
        </div>
        <FieldError id="stars-error" show={state.field === 'stars'} message={state.error} />
      </fieldset>

      <div>
        <label htmlFor="comment" className="block text-sm font-medium text-ink">
          Comment (optional)
        </label>
        <textarea
          id="comment"
          name="comment"
          rows={2}
          maxLength={500}
          aria-invalid={state.field === 'comment' || undefined}
          aria-describedby={state.field === 'comment' ? 'comment-error' : undefined}
          className="field mt-1.5"
        />
        <FieldError id="comment-error" show={state.field === 'comment'} message={state.error} />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="btn-primary"
      >
        {pending ? 'Saving…' : 'Send rating'}
      </button>

      {state.error && !state.field ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
