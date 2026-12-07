'use client';

import type { Report } from '@/lib/api/client';
import { LoadMore, usePagedList } from '@/components/LoadMore';
import { loadReports } from './actions';
import { ReportRow } from './ReportRow';

export function ReportList({
  status,
  initialItems,
  nextCursor,
}: {
  status: 'open' | 'resolved';
  initialItems: Report[];
  nextCursor?: string | null;
}) {
  const list = usePagedList(
    initialItems,
    nextCursor,
    (c) => loadReports(status, c),
    (r) => r.id,
  );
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
