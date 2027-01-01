'use client';

import { useState, useTransition } from 'react';

/** What a page loader (a server action) returns. */
export type Page<T> = { items?: T[]; next_cursor?: string | null; error?: string };

/**
 * Server-paginated list state. The first page is server-rendered; later pages
 * are fetched by cursor and appended. The page size is the server's (20, the
 * same as the mobile apps), so nobody downloads every job at once.
 */
export function usePagedList<T>(
  initialItems: T[],
  initialCursor: string | null | undefined,
  load: (cursor: string) => Promise<Page<T>>,
  keyOf: (item: T) => string,
) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor ?? null);
  const [error, setError] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<number | null>(null);
  const [pending, start] = useTransition();

  function loadMore() {
    if (!cursor) return;
    setError(null);
    start(async () => {
      const page = await load(cursor);
      if (page.error || !page.items) {
        setError(page.error ?? 'Could not load more. Please try again.');
        return;
      }
      // Drop rows already shown: a row can shift across a page boundary
      // between requests, and a duplicate key would confuse React.
      const seen = new Set(items.map(keyOf));
      const added = page.items.filter((i) => !seen.has(keyOf(i)));
      setItems((prev) => [...prev, ...added]);
      // A page with nothing new means the cursor is not moving us forward;
      // stop offering a button that would loop.
      setCursor(added.length === 0 ? null : (page.next_cursor ?? null));
      setLastAdded(added.length);
    });
  }

  return { items, hasMore: cursor !== null, loadMore, pending, error, lastAdded };
}

/**
 * The "Load more" control. A real button, and a polite live region that says
 * how many rows arrived — otherwise a screen-reader user presses it and hears
 * nothing while the list quietly grows below them.
 */
export function LoadMore({
  hasMore,
  pending,
  error,
  lastAdded,
  onLoadMore,
  noun = 'items',
}: {
  hasMore: boolean;
  pending: boolean;
  error: string | null;
  lastAdded: number | null;
  onLoadMore: () => void;
  noun?: string;
}) {
  return (
    <div className="mt-5 flex flex-col items-center gap-2">
      {hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={pending}
          className="btn-secondary w-full sm:w-auto"
        >
          {pending ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
      <p aria-live="polite" className="text-sm text-muted">
        {pending
          ? ''
          : lastAdded === null
            ? ''
            : lastAdded === 0
              ? `No more ${noun}.`
              : `${lastAdded} more ${noun} loaded.${hasMore ? '' : ' That is all of them.'}`}
      </p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
