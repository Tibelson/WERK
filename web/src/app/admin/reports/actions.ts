'use server';

import { revalidatePath } from 'next/cache';
import { asApiError, messageForError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';

export type ResolveState = { error?: string; ok?: string };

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
  const { error, response } = await api.POST('/v1/admin/reports/{report_id}/resolve', {
    params: { path: { report_id: id } },
    body: { resolution },
  });

  if (error) {
    const apiError = asApiError(error);
    return { error: messageForError(apiError?.code, `Could not resolve (${response?.status}).`) };
  }

  revalidatePath('/admin/reports');
  return { ok: 'Resolved. Completion is unblocked for this agreement.' };
}
