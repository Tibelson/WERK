'use client';

import { useActionState } from 'react';
import { requestOtp, type FormState } from './actions';
import { FieldError, SubmitButton } from '@/components/ui/Form';

export function PhoneForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestOtp, {});

  return (
    <form action={action} className="mt-5 space-y-4" noValidate>
      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-ink">
          Phone number
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="024 123 4567"
          aria-describedby={state.field === 'phone' && state.error ? 'phone-error' : 'phone-hint'}
          aria-invalid={state.field === 'phone' && state.error ? true : undefined}
          // Room for the hint and the button, so both scroll into view with the
          // field when the keyboard opens.
          className="field mt-1.5 scroll-mb-32"
        />
        <p id="phone-hint" className="mt-1.5 text-[0.8125rem] text-muted">
          Ghana numbers only. Starts 0 or +233.
        </p>
        <FieldError id="phone-error" show={state.field === 'phone'} message={state.error} />
      </div>
      <SubmitButton pending={pending} pendingLabel="Sending code…">
        Send me a code
      </SubmitButton>
    </form>
  );
}
