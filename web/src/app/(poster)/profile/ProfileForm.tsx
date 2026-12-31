'use client';

import { useActionState } from 'react';
import { FieldError } from '@/components/ui/Form';
import { Icon } from '@/components/ui/Icon';
import { ErrorState } from '@/components/ui/States';
import { updateProfile, type ProfileState } from './actions';

export function ProfileForm({ name, area }: { name: string; area: string }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateProfile, {});
  // After a save the server's answer is the new baseline for "what changed".
  const saved = { name: state.me?.name ?? name, area: state.me?.area ?? area };

  return (
    <form action={action} className="card space-y-5 p-4" noValidate>
      <input type="hidden" name="was_name" value={saved.name} />
      <input type="hidden" name="was_area" value={saved.area} />

      <div>
        <label htmlFor="name" className="block text-sm font-medium text-ink">
          Name or business name
        </label>
        <p id="name-hint" className="mb-1.5 mt-0.5 text-[0.8125rem] text-muted">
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
          className="field"
        />
        <FieldError id="name-error" show={state.field === 'name'} message={state.error} />
      </div>

      <div>
        <label htmlFor="area" className="block text-sm font-medium text-ink">
          Area
        </label>
        <p id="area-hint" className="mb-1.5 mt-0.5 text-[0.8125rem] text-muted">
          The town or neighbourhood you usually hire in, e.g. Adum.
        </p>
        <input
          id="area"
          name="area"
          defaultValue={saved.area}
          maxLength={80}
          aria-invalid={state.field === 'area' || undefined}
          aria-describedby={state.field === 'area' ? 'area-hint area-error' : 'area-hint'}
          className="field"
        />
        <FieldError id="area-error" show={state.field === 'area'} message={state.error} />
      </div>

      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? 'Saving…' : 'Save changes'}
      </button>

      {state.error && !state.field ? <ErrorState message={state.error} /> : null}
      {state.ok && !state.error ? (
        <p role="status" className="flex items-start gap-1.5 text-sm font-medium text-ok">
          <Icon name="tick" size={18} strokeWidth={2.25} className="mt-px" />
          <span>{state.ok}</span>
        </p>
      ) : null}
    </form>
  );
}
