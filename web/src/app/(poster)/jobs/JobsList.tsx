'use client';

import type { Job, JobCompact } from '@/lib/api/client';
import { JobsTable } from '@/components/JobsTable';
import { LoadMore, usePagedList } from '@/components/LoadMore';
import { loadJobs } from './actions';

export function JobsList({
  initialItems,
  nextCursor,
}: {
  initialItems: (JobCompact | Job)[];
  nextCursor?: string | null;
}) {
  const list = usePagedList(initialItems, nextCursor, loadJobs, (j) => j.id);
  return (
    <>
      <JobsTable jobs={list.items} />
      <LoadMore
        hasMore={list.hasMore}
        pending={list.pending}
        error={list.error}
        lastAdded={list.lastAdded}
        onLoadMore={list.loadMore}
        noun="jobs"
      />
    </>
  );
}
