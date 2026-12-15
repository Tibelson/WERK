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
      <p role="status" className="text-sm text-ok">
        {state.ok}
      </p>
    );
  }

  return (
    <form action={action} className="max-w-md space-y-4">
      <input type="hidden" name="agreement_id" value={agreementId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />

      <fieldset aria-describedby={state.field === 'stars' ? 'stars-error' : undefined}>
        <legend className="text-sm font-medium text-paper">How did the worker do?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LABELS.map((label, i) => {
            const n = i + 1;
            return (
              <label
                key={n}
                className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[14px] border border-charcoal bg-surface px-3 py-2 text-sm text-paper has-[:checked]:border-2 has-[:checked]:border-copper has-[:checked]:font-bold has-[:checked]:text-copper has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-copper"
              >
                <input type="radio" name="stars" value={n} required className="sr-only" />
                <span aria-hidden="true">{'★'.repeat(n)}</span>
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
        <label htmlFor="comment" className="block text-sm font-medium text-paper">
          Comment (optional)
        </label>
        <textarea
          id="comment"
          name="comment"
          rows={2}
          maxLength={500}
          aria-invalid={state.field === 'comment' || undefined}
          aria-describedby={state.field === 'comment' ? 'comment-error' : undefined}
          className="field text-sm"
        />
        <FieldError id="comment-error" show={state.field === 'comment'} message={state.error} />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="btn-primary text-sm"
      >
        {pending ? 'Saving…' : 'Send rating'}
      </button>

      {state.error && !state.field ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
