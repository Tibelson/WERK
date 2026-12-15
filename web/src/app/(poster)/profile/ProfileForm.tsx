'use client';

import { useActionState } from 'react';
import { FieldError } from '@/components/ui/Form';
import { updateProfile, type ProfileState } from './actions';

export function ProfileForm({ name, area }: { name: string; area: string }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateProfile, {});
  // After a save the server's answer is the new baseline for "what changed".
  const saved = { name: state.me?.name ?? name, area: state.me?.area ?? area };

  const inputClass =
    'field text-base';

  return (
    <form action={action} className="max-w-md space-y-4" noValidate>
      <input type="hidden" name="was_name" value={saved.name} />
      <input type="hidden" name="was_area" value={saved.area} />

      <div>
        <label htmlFor="name" className="block text-sm font-medium text-paper">
          Name or business name
        </label>
        <p id="name-hint" className="mb-1 text-xs text-muted">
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
        <label htmlFor="area" className="block text-sm font-medium text-paper">
          Area
        </label>
        <p id="area-hint" className="mb-1 text-xs text-muted">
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
        className="btn-primary text-sm"
      >
        {pending ? 'Saving…' : 'Save changes'}
      </button>

      {(state.error && !state.field) || state.ok ? (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`text-sm ${state.error ? 'text-danger' : 'text-ok'}`}
        >
          {state.error ?? state.ok}
        </p>
      ) : null}
    </form>
  );
}
