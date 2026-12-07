'use client';

import { useActionState } from 'react';
import { FieldError } from '@/components/ui/Form';
import { updateProfile, type ProfileState } from './actions';

export function ProfileForm({ name, area }: { name: string; area: string }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateProfile, {});
  // After a save the server's answer is the new baseline for "what changed".
  const saved = { name: state.me?.name ?? name, area: state.me?.area ?? area };

  const inputClass =
    'w-full rounded-md border border-gray-300 px-3 py-2 text-base aria-[invalid=true]:border-danger-700';

  return (
    <form action={action} className="max-w-md space-y-4" noValidate>
      <input type="hidden" name="was_name" value={saved.name} />
      <input type="hidden" name="was_area" value={saved.area} />

      <div>
        <label htmlFor="name" className="block text-sm font-medium text-gray-900">
          Name or business name
        </label>
        <p id="name-hint" className="mb-1 text-xs text-gray-500">
          Workers see this on your jobs.
        </p>
        <input
          id="name"
          name="name"
          defaultValue={saved.name}
          maxLength={80}
          autoComplete="organization"
          aria-invalid={state.field === 'name' || undefined}
          aria-describedby={state.field === 'name' ? 'name-hint name-error' : 'name-hint'}
          className={inputClass}
        />
        <FieldError id="name-error" show={state.field === 'name'} message={state.error} />
      </div>

      <div>
        <label htmlFor="area" className="block text-sm font-medium text-gray-900">
          Area
        </label>
        <p id="area-hint" className="mb-1 text-xs text-gray-500">
          The town or neighbourhood you usually hire in, e.g. Adum.
        </p>
        <input
          id="area"
          name="area"
          defaultValue={saved.area}
          maxLength={80}
          aria-invalid={state.field === 'area' || undefined}
          aria-describedby={state.field === 'area' ? 'area-hint area-error' : 'area-hint'}
          className={inputClass}
        />
        <FieldError id="area-error" show={state.field === 'area'} message={state.error} />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? 'Saving…' : 'Save changes'}
      </button>

      {(state.error && !state.field) || state.ok ? (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`text-sm ${state.error ? 'text-danger-700' : 'text-ok-700'}`}
        >
          {state.error ?? state.ok}
        </p>
      ) : null}
    </form>
  );
}
