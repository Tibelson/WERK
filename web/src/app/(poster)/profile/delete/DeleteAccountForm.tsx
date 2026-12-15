'use client';

import { useActionState } from 'react';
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
        <p role="alert" className="card w-full border border-danger/40 px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} aria-live="polite" className="btn-danger-fill text-sm">
        {pending ? 'Deleting…' : 'Delete my account'}
      </button>
    </form>
  );
}
