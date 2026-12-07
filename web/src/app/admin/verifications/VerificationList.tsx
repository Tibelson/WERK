'use client';

import type { Verification } from '@/lib/api/client';
import { LoadMore, usePagedList } from '@/components/LoadMore';
import { loadVerifications } from './actions';
import { VerificationRow } from './VerificationRow';

export function VerificationList({
  status,
  initialItems,
  nextCursor,
  empty,
}: {
  status: 'pending' | 'approved' | 'rejected';
  initialItems: Verification[];
  nextCursor?: string | null;
  empty: React.ReactNode;
}) {
  const list = usePagedList(
    initialItems,
    nextCursor,
    (c) => loadVerifications(status, c),
    (v) => v.id,
  );
  if (list.items.length === 0) return empty;
  return (
    <>
      <ul className="border-t border-gray-200">
        {list.items.map((item) => (
          <VerificationRow key={item.id} item={item} />
        ))}
      </ul>
      <LoadMore
        hasMore={list.hasMore}
        pending={list.pending}
        error={list.error}
        lastAdded={list.lastAdded}
        onLoadMore={list.loadMore}
        noun="submissions"
      />
    </>
  );
}
