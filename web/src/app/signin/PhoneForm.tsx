'use client';

import { useActionState } from 'react';
import { requestOtp, type FormState } from './actions';
import { FieldError, SubmitButton } from '@/components/ui/Form';

export function PhoneForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestOtp, {});

  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-gray-900">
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
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-base focus:border-brand-500"
        />
        <p id="phone-hint" className="mt-1 text-xs text-gray-500">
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
