'use client';

/**
 * Form primitives.
 *
 * Errors are tied to their field with `aria-describedby` + `aria-invalid`, not
 * just coloured red — a screen reader user and a colour-blind user both need to
 * know *which* field is wrong (accessibility-check skill).
 */

export function FieldError({
  id,
  show,
  message,
}: {
  id: string;
  show: boolean;
  message?: string;
}) {
  if (!show || !message) return null;
  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1 text-sm text-danger-700">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden className="mt-0.5 shrink-0">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.7 3h1.4v5H7.3zm0 6h1.4v1.5H7.3z" />
      </svg>
      <span>{message}</span>
    </p>
  );
}

export function SubmitButton({
  pending,
  children,
  pendingLabel = 'Working…',
}: {
  pending: boolean;
  children: React.ReactNode;
  pendingLabel?: string;
}) {
  return (
    <button
      type="submit"
      disabled={pending}
      // aria-live so the state change is announced, not just visible.
      aria-live="polite"
      className="w-full rounded-md bg-brand-600 px-4 py-2.5 text-base font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
