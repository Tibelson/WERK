'use server';

import { asApiError, messageForError, type Report } from '@/lib/api/client';
import type { Page } from '@/components/LoadMore';
import { authedApi } from '@/lib/api/server';

export type ResolveState = { error?: string; ok?: string; report?: Report };

/**
 * Resolve a report.
 *
 * Resolving unfreezes completion for the agreement, so the resolution text is
 * the record of what was decided and why. Audited server-side.
 */
export async function resolveReport(
  _prev: ResolveState,
  formData: FormData,
): Promise<ResolveState> {
  const id = String(formData.get('report_id') ?? '');
  const resolution = String(formData.get('resolution') ?? '').trim();

  if (!id) return { error: 'Missing report.' };
  if (resolution.length < 10) {
    return { error: 'Write what was decided — this is the record both sides may rely on.' };
  }

  const api = await authedApi();
  const { data, error, response } = await api.POST('/v1/admin/reports/{report_id}/resolve', {
    params: { path: { report_id: id } },
    body: { resolution },
  });

  if (error) {
    const apiError = asApiError(error);
    return { error: messageForError(apiError?.code, `Could not resolve (${response?.status}).`) };
  }

  // No revalidatePath: the row updates from the server's answer and stays in
  // place showing the outcome. Re-rendering the queue would drop the decided
  // row (and its confirmation) the moment it leaves this tab. The page is
  // dynamic, so the next visit shows the fresh queue.
  return { ok: 'Resolved. Completion is unblocked for this agreement.', report: data };
}

/** The next page of the queue, for "Load more". */
export async function loadReports(
  status: 'open' | 'resolved',
  cursor: string,
): Promise<Page<Report>> {
  const api = await authedApi();
  const { data, error, response } = await api.GET('/v1/admin/reports', {
    params: { query: { status, cursor } },
  });
  if (error || !data) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not load more (${response?.status}).`),
    };
  }
  return { items: data.items, next_cursor: data.next_cursor };
}
