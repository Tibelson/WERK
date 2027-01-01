'use client';

import { useActionState } from 'react';
import { ErrorState } from '@/components/ui/States';
import { deleteAccount, type DeleteAccountState } from '../actions';

/**
 * The final, irreversible button. A server action, so it also works before
 * the page's JavaScript has loaded (progressive enhancement).
 */
export function DeleteAccountForm() {
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(
    deleteAccount,
    {},
  );

  return (
    <form action={action} className="contents">
      <input type="hidden" name="confirm" value="delete" />
      {state.error ? (
        <div className="w-full">
          <ErrorState message={state.error} />
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        aria-live="polite"
        className="btn-danger-fill w-full sm:w-auto"
      >
        {pending ? 'Deleting…' : 'Delete my account'}
      </button>
    </form>
  );
}
