'use client';

import type { Applicant } from '@/lib/api/client';
import { LoadMore, usePagedList } from '@/components/LoadMore';
import { loadApplicants } from './actions';
import { ApplicantRow } from './ApplicantRow';

export function ApplicantList({
  jobId,
  initialItems,
  nextCursor,
}: {
  jobId: string;
  initialItems: Applicant[];
  nextCursor?: string | null;
}) {
  const list = usePagedList(
    initialItems,
    nextCursor,
    (c) => loadApplicants(jobId, c),
    (a) => a.application_id,
  );
  return (
    <>
      <ul className="border-t border-gray-200">
        {list.items.map((a) => (
          <ApplicantRow key={a.application_id} applicant={a} jobId={jobId} />
        ))}
      </ul>
      <LoadMore
        hasMore={list.hasMore}
        pending={list.pending}
        error={list.error}
        lastAdded={list.lastAdded}
        onLoadMore={list.loadMore}
        noun="applicants"
      />
    </>
  );
}
