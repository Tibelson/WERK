'use server';

import { revalidatePath } from 'next/cache';
import { asApiError, messageForError, type Applicant } from '@/lib/api/client';
import type { Page } from '@/components/LoadMore';
import { authedApi } from '@/lib/api/server';
import { newIdempotencyKey } from '@/lib/idempotency';

export type DecisionState = { error?: string; ok?: string };

/**
 * Accept an applicant.
 *
 * Carries an Idempotency-Key, because a retry (or an impatient double-click on
 * a slow connection) must not create two agreements. The server runs the slot
 * check and agreement snapshot in one transaction and returns SLOTS_FULL if the
 * last slot went while this request was in flight — which is a normal outcome
 * to show the poster, not an error to hide.
 */
export async function acceptApplicant(
  _prev: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  const applicationId = String(formData.get('application_id') ?? '');
  const jobId = String(formData.get('job_id') ?? '');
  const name = String(formData.get('name') ?? 'the worker');
  if (!applicationId || !jobId) return { error: 'Missing application.' };

  const api = await authedApi();
  const { error, response } = await api.POST('/v1/applications/{application_id}/accept', {
    params: {
      path: { application_id: applicationId },
      header: { 'Idempotency-Key': newIdempotencyKey() },
    },
  });

  if (error) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not accept (${response?.status}).`),
    };
  }

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath('/jobs');
  return { ok: `${name} is confirmed. We've sent them the details by SMS.` };
}

export async function rejectApplicant(
  _prev: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  const applicationId = String(formData.get('application_id') ?? '');
  const jobId = String(formData.get('job_id') ?? '');
  if (!applicationId || !jobId) return { error: 'Missing application.' };

  const api = await authedApi();
  const { error, response } = await api.POST('/v1/applications/{application_id}/reject', {
    params: { path: { application_id: applicationId } },
  });

  if (error) {
    const apiError = asApiError(error);
    return { error: messageForError(apiError?.code, `Could not reject (${response?.status}).`) };
  }

  revalidatePath(`/jobs/${jobId}`);
  return { ok: 'Applicant declined.' };
}

/** The next page of applicants, for "Load more". */
export async function loadApplicants(jobId: string, cursor: string): Promise<Page<Applicant>> {
  const api = await authedApi();
  const { data, error, response } = await api.GET('/v1/jobs/{job_id}/applications', {
    params: { path: { job_id: jobId }, query: { cursor } },
  });
  if (error || !data) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not load more (${response?.status}).`),
    };
  }
  return { items: data.items, next_cursor: data.next_cursor };
}
