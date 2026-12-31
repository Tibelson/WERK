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
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden className="mt-[3px] shrink-0">
        <path d="M8 1.5 15.2 14H.8zM7.3 6v4h1.4V6zm0 5v1.4h1.4V11z" />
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
      className="btn-primary min-h-[52px] sm:w-full"
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
