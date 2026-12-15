'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { createJob, type JobFormState } from './actions';
import { CATEGORIES, PAY_UNITS, CATEGORY_LABELS, UNIT_LABELS } from './fields';
import { FieldError, SubmitButton } from '@/components/ui/Form';
import {
  DRAFT_FIELDS,
  newDraftId,
  pickDraftValues,
  readDraft,
  writeDraft,
  type JobDraft,
} from '@/lib/jobDraft';

const field = 'field mt-1 text-base';
const SAVE_DELAY_MS = 400;

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Keeps the form in a draft on this device as the poster types, and puts it
 * back when they return — offline, or after closing the tab. The draft is
 * cleared once the post succeeds (see `DraftCleanup`).
 */
function useJobDraft(form: React.RefObject<HTMLFormElement | null>, restore: boolean) {
  const [draftId, setDraftId] = useState('');
  const [status, setStatus] = useState<'idle' | 'saved' | 'restored'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const existing = readDraft(storage());
    // Hydration-safe: storage is only readable after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraftId(existing?.id ?? newDraftId());
    const el = form.current;
    if (!existing || !restore || !el) return;
    for (const name of DRAFT_FIELDS) {
      const input = el.elements.namedItem(name);
      const value = existing.values[name];
      if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        input.checked = value === 'on';
      } else if (
        (input instanceof HTMLInputElement ||
          input instanceof HTMLSelectElement ||
          input instanceof HTMLTextAreaElement) &&
        value !== undefined
      ) {
        input.value = value;
      }
    }
    setStatus('restored');
  }, [form, restore]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onChange = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = form.current;
      if (!el || !draftId) return;
      const draft: JobDraft = {
        id: draftId,
        savedAt: Date.now(),
        values: pickDraftValues(new FormData(el)),
      };
      if (writeDraft(storage(), draft)) setStatus('saved');
    }, SAVE_DELAY_MS);
  };

  return { draftId, status, onChange };
}

export function JobForm() {
  const [state, action, pending] = useActionState<JobFormState, FormData>(createJob, {});
  const err = (name: string) => state.fieldErrors?.[name];
  const val = (name: string) => state.values?.[name] ?? '';
  const formRef = useRef<HTMLFormElement>(null);
  // After a failed post the server echoes the values back; those win.
  const draft = useJobDraft(formRef, !state.values);

  return (
    <form
      ref={formRef}
      action={action}
      onInput={draft.onChange}
      onChange={draft.onChange}
      className="max-w-xl space-y-6"
      noValidate
    >
      <input type="hidden" name="draft_id" value={draft.draftId} />
      {state.error ? (
        <div role="alert" className="rounded-[14px] border border-danger/40 bg-surface px-4 py-3 text-sm text-danger">
          {state.error}
        </div>
      ) : null}

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold uppercase tracking-wide text-muted">
          What
        </legend>

        <div>
          <label htmlFor="title" className="block text-sm font-medium text-paper">
            Job title
          </label>
          <input
            id="title" name="title" required defaultValue={val('title')}
            placeholder="Weekend waiter"
            aria-invalid={err('title') ? true : undefined}
            aria-describedby={err('title') ? 'title-error' : undefined}
            className={field}
          />
          <FieldError id="title-error" show={!!err('title')} message={err('title')} />
        </div>

        <div>
          <label htmlFor="category" className="block text-sm font-medium text-paper">
            Category
          </label>
          <select
            id="category" name="category" required defaultValue={val('category')}
            aria-invalid={err('category') ? true : undefined}
            aria-describedby={err('category') ? 'category-error' : undefined}
            className={field}
          >
            <option value="">Choose…</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>
            ))}
          </select>
          <FieldError id="category-error" show={!!err('category')} message={err('category')} />
        </div>

        <div>
          <label htmlFor="description" className="block text-sm font-medium text-paper">
            Details <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="description" name="description" rows={3} defaultValue={val('description')}
            placeholder="What the work involves, what to bring, what to wear."
            className={field}
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold uppercase tracking-wide text-muted">
          Where
        </legend>

        <div>
          <label htmlFor="area" className="block text-sm font-medium text-paper">
            Area
          </label>
          <input
            id="area" name="area" required defaultValue={val('area')} placeholder="Adum"
            aria-invalid={err('area') ? true : undefined}
            aria-describedby={err('area') ? 'area-error' : undefined}
            className={field}
          />
          <FieldError id="area-error" show={!!err('area')} message={err('area')} />
        </div>

        <div>
          <label htmlFor="landmark" className="block text-sm font-medium text-paper">
            Landmark <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="landmark" name="landmark" defaultValue={val('landmark')}
            placeholder="Behind Adum post office"
            aria-describedby="landmark-hint"
            className={field}
          />
          <p id="landmark-hint" className="mt-1 text-xs text-muted">
            How people will actually find the place.
          </p>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold uppercase tracking-wide text-muted">
          When &amp; pay
        </legend>

        <div>
          <label htmlFor="starts_at" className="block text-sm font-medium text-paper">
            Starts
          </label>
          <input
            id="starts_at" name="starts_at" type="datetime-local" required
            defaultValue={val('starts_at')}
            aria-invalid={err('starts_at') ? true : undefined}
            aria-describedby={err('starts_at') ? 'starts_at-error' : 'starts_at-hint'}
            className={field}
          />
          <p id="starts_at-hint" className="mt-1 text-xs text-muted">Ghana time.</p>
          <FieldError id="starts_at-error" show={!!err('starts_at')} message={err('starts_at')} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pay" className="block text-sm font-medium text-paper">
              Pay (GHS)
            </label>
            <input
              id="pay" name="pay" inputMode="decimal" required defaultValue={val('pay')}
              placeholder="80"
              aria-invalid={err('pay') ? true : undefined}
              aria-describedby={err('pay') ? 'pay-error' : undefined}
              className={field}
            />
            <FieldError id="pay-error" show={!!err('pay')} message={err('pay')} />
          </div>
          <div>
            <label htmlFor="pay_unit" className="block text-sm font-medium text-paper">
              Paid
            </label>
            <select
              id="pay_unit" name="pay_unit" required defaultValue={val('pay_unit') || 'shift'}
              aria-invalid={err('pay_unit') ? true : undefined}
              aria-describedby={err('pay_unit') ? 'pay_unit-error' : undefined}
              className={field}
            >
              {PAY_UNITS.map((u) => (
                <option key={u} value={u}>{UNIT_LABELS[u] ?? u}</option>
              ))}
            </select>
            <FieldError id="pay_unit-error" show={!!err('pay_unit')} message={err('pay_unit')} />
          </div>
        </div>

        <div>
          <label htmlFor="slots" className="block text-sm font-medium text-paper">
            Workers needed
          </label>
          <input
            id="slots" name="slots" type="number" min={1} max={50} required
            defaultValue={val('slots') || '1'}
            aria-invalid={err('slots') ? true : undefined}
            aria-describedby={err('slots') ? 'slots-error' : undefined}
            className={`${field} max-w-[8rem]`}
          />
          <FieldError id="slots-error" show={!!err('slots')} message={err('slots')} />
        </div>

        <div className="flex items-start gap-2">
          <input
            id="requires_verified_worker"
            name="requires_verified_worker"
            type="checkbox"
            className="mt-1 h-5 w-5 accent-copper"
            aria-describedby="verified-hint"
          />
          <div>
            <label htmlFor="requires_verified_worker" className="text-sm font-medium text-paper">
              Only accept ID-verified workers
            </label>
            <p id="verified-hint" className="text-xs text-muted">
              Fewer people will see the job, but each one has had their ID checked.
            </p>
          </div>
        </div>
      </fieldset>

      <SubmitButton pending={pending} pendingLabel="Posting…">
        Post this job
      </SubmitButton>
      <p role="status" className="min-h-4 text-xs text-muted">
        {draft.status === 'restored'
          ? 'Your saved draft is back.'
          : draft.status === 'saved'
            ? 'Draft saved on this device.'
            : ''}
      </p>
      <p className="text-xs text-muted">
        WERK records the agreed pay. You pay the worker directly in cash or mobile money.
      </p>
    </form>
  );
}
