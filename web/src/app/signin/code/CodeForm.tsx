'use client';

import { useActionState } from 'react';
import { verifyOtp, type FormState } from '../actions';
import { FieldError, SubmitButton } from '@/components/ui/Form';

export function CodeForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyOtp, {});

  // No hidden phone field: the server reads it from the httpOnly cookie, so the
  // number never appears in the HTML or in a form submission body.
  return (
    <form action={action} className="mt-5 space-y-4" noValidate>
      <div>
        <label htmlFor="code" className="block text-sm font-medium text-ink">
          6-digit code
        </label>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
          aria-describedby={state.error ? 'code-error' : undefined}
          aria-invalid={state.error ? true : undefined}
          // The indent balances the space after the last digit, so the code is centred.
          className="field mt-1.5 min-h-14 scroll-mb-28 text-center indent-[0.4em] text-2xl font-semibold tracking-[0.4em] tabular-nums"
        />
        <FieldError id="code-error" show={!!state.error} message={state.error} />
      </div>
      <SubmitButton pending={pending} pendingLabel="Checking…">
        Sign in
      </SubmitButton>
    </form>
  );
}
