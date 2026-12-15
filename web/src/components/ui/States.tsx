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
    <div className="card border border-dashed border-charcoal px-6 py-10 text-center">
      <p className="text-base font-medium text-paper">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-prose text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="card border border-danger/40 px-4 py-3 text-sm text-danger"
    >
      <p className="flex items-start gap-1.5 font-medium">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden className="mt-0.5 shrink-0">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.7 3h1.4v5H7.3zm0 6h1.4v1.5H7.3z" />
        </svg>
        <span>{message}</span>
      </p>
      {retry ? <div className="mt-3">{retry}</div> : null}
    </div>
  );
}

/**
 * Skeleton rows. `aria-busy` + a polite live region, so a screen reader is told
 * the table is loading instead of reading an empty table.
 */
export function LoadingRows({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="space-y-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-14 animate-pulse rounded-[20px] bg-surface" />
      ))}
    </div>
  );
}
