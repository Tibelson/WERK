'use client';

import type { Report } from '@/lib/api/client';
import { LoadMore, usePagedList } from '@/components/LoadMore';
import { loadReports } from './actions';
import { ReportRow } from './ReportRow';

export function ReportList({
  status,
  initialItems,
  nextCursor,
  empty,
}: {
  status: 'open' | 'resolved';
  initialItems: Report[];
  nextCursor?: string | null;
  empty: React.ReactNode;
}) {
  const list = usePagedList(
    initialItems,
    nextCursor,
    (c) => loadReports(status, c),
    (r) => r.id,
  );
  if (list.items.length === 0) return empty;
  return (
    <>
      <ul className="border-t border-gray-200">
        {list.items.map((r) => (
          <ReportRow key={r.id} report={r} />
        ))}
      </ul>
      <LoadMore
        hasMore={list.hasMore}
        pending={list.pending}
        error={list.error}
        lastAdded={list.lastAdded}
        onLoadMore={list.loadMore}
        noun="reports"
      />
    </>
  );
}
