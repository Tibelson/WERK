'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { createJob, type JobFormState } from './actions';
import { CATEGORIES, PAY_UNITS, CATEGORY_LABELS, UNIT_LABELS } from './fields';
import { FieldError, SubmitButton } from '@/components/ui/Form';
import { ErrorState } from '@/components/ui/States';
import {
  DRAFT_FIELDS,
  newDraftId,
  pickDraftValues,
  readDraft,
  writeDraft,
  type JobDraft,
} from '@/lib/jobDraft';

const field = 'field mt-1.5';
const label = 'block text-sm font-medium text-ink';
const hint = 'mt-1.5 text-[0.8125rem] text-muted';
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
      {state.error ? <ErrorState message={state.error} /> : null}

      <fieldset className="min-w-0">
        <legend className="eyebrow mb-2 px-4">What</legend>
        <div className="card space-y-5 p-4">
          <div>
            <label htmlFor="title" className={label}>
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
            <label htmlFor="category" className={label}>
              Kind of work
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
            <label htmlFor="description" className={label}>
              Details <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="description" name="description" rows={3} defaultValue={val('description')}
              placeholder="What the work involves, what to bring, what to wear."
              className={field}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="eyebrow mb-2 px-4">Where</legend>
        <div className="card space-y-5 p-4">
          <div>
            <label htmlFor="area" className={label}>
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
            <label htmlFor="landmark" className={label}>
              Landmark <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="landmark" name="landmark" defaultValue={val('landmark')}
              placeholder="Behind Adum post office"
              aria-describedby="landmark-hint"
              className={field}
            />
            <p id="landmark-hint" className={hint}>
              How people will actually find the place.
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="eyebrow mb-2 px-4">When &amp; pay</legend>
        <div className="card space-y-5 p-4">
          <div>
            <label htmlFor="starts_at" className={label}>
              Starts
            </label>
            <input
              id="starts_at" name="starts_at" type="datetime-local" required
              defaultValue={val('starts_at')}
              aria-invalid={err('starts_at') ? true : undefined}
              aria-describedby={err('starts_at') ? 'starts_at-error' : 'starts_at-hint'}
              className={field}
            />
            <p id="starts_at-hint" className={hint}>Ghana time.</p>
            <FieldError id="starts_at-error" show={!!err('starts_at')} message={err('starts_at')} />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="pay" className={label}>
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
              <label htmlFor="pay_unit" className={label}>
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
            <label htmlFor="slots" className={label}>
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

          {/* The whole row is the label, so the target is bigger than the box. */}
          <div className="border-t border-line pt-3">
            <label
              htmlFor="requires_verified_worker"
              className="flex min-h-11 items-center gap-3 text-sm font-medium text-ink"
            >
              <input
                id="requires_verified_worker"
                name="requires_verified_worker"
                type="checkbox"
                className="size-6 shrink-0 accent-ink"
                aria-describedby="verified-hint"
              />
              Only accept ID-verified workers
            </label>
            <p id="verified-hint" className="pl-9 text-[0.8125rem] text-muted">
              Fewer people will see the job, but each one has had their ID checked.
            </p>
          </div>
        </div>
      </fieldset>

      <div>
        <SubmitButton pending={pending} pendingLabel="Posting…">
          Post this job
        </SubmitButton>
        <p role="status" className="mt-3 min-h-5 text-center text-[0.8125rem] text-muted">
          {draft.status === 'restored'
            ? 'Your saved draft is back.'
            : draft.status === 'saved'
              ? 'Draft saved on this device.'
              : ''}
        </p>
        <p className="mt-1 text-center text-[0.8125rem] text-muted">
          WERK records the agreed pay. You pay the worker directly in cash or mobile money.
        </p>
      </div>
    </form>
  );
}
