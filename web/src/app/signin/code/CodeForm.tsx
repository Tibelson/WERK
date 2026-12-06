'use client';

import { useActionState } from 'react';
import { verifyOtp, type FormState } from '../actions';
import { FieldError, SubmitButton } from '@/components/ui/Form';

export function CodeForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyOtp, {});

  // No hidden phone field: the server reads it from the httpOnly cookie, so the
  // number never appears in the HTML or in a form submission body.
  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <div>
        <label htmlFor="code" className="block text-sm font-medium text-gray-900">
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
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-center text-2xl tracking-[0.4em] tabular-nums focus:border-brand-500"
        />
        <FieldError id="code-error" show={!!state.error} message={state.error} />
      </div>
      <SubmitButton pending={pending} pendingLabel="Checking…">
        Sign in
      </SubmitButton>
    </form>
  );
}
