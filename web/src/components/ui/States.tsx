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
    <div className="rounded-lg border border-dashed border-gray-300 px-6 py-10 text-center">
      <p className="text-base font-medium text-gray-900">{title}</p>
      {body ? <p className="mx-auto mt-1 max-w-prose text-sm text-gray-600">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-danger-700/30 bg-danger-50 px-4 py-3 text-sm text-danger-700"
    >
      <p className="font-medium">{message}</p>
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
        <div key={i} className="h-14 animate-pulse rounded-md bg-gray-100" />
      ))}
    </div>
  );
}
