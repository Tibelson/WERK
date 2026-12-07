'use server';

import { asApiError, messageForError, type JobCompact, type Job } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import type { Page } from '@/components/LoadMore';

/** The next page of jobs, for "Load more". Same `fields=compact` as page one. */
export async function loadJobs(cursor: string): Promise<Page<JobCompact | Job>> {
  const api = await authedApi();
  const { data, error, response } = await api.GET('/v1/jobs', {
    params: { query: { fields: 'compact', cursor } },
  });
  if (error || !data) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not load more (${response?.status}).`),
    };
  }
  return { items: data.items, next_cursor: data.next_cursor };
}
