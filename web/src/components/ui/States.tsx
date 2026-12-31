/**
 * Empty, loading and error states. Every list and detail screen renders all
 * three — the web-page skill treats a screen with only a happy path as
 * unfinished.
 */

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card px-6 py-10 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-prose text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-card bg-danger-soft px-4 py-3.5 text-sm text-danger"
    >
      <p className="flex items-start gap-1.5 font-medium">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden className="mt-[3px] shrink-0">
          <path d="M8 1.5 15.2 14H.8zM7.3 6v4h1.4V6zm0 5v1.4h1.4V11z" />
        </svg>
        <span>{message}</span>
      </p>
      {retry ? <div className="mt-3">{retry}</div> : null}
    </div>
  );
}

/**
 * Placeholder rows. They keep still: nothing in WERK moves on a loop. `aria-busy`
 * + a polite live region, so a screen reader is told the table is loading
 * instead of reading an empty table.
 */
export function LoadingRows({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card h-20" />
      ))}
    </div>
  );
}
