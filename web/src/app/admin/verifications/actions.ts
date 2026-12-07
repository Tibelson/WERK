'use server';

import { asApiError, messageForError, type Verification } from '@/lib/api/client';
import type { Page } from '@/components/LoadMore';
import { authedApi } from '@/lib/api/server';

export type DecisionState = { error?: string; ok?: string; item?: Verification };

/**
 * Approve or reject an ID submission.
 *
 * Approving moves the user to tier 2 (ID verified). The server writes an audit
 * entry recording who decided what and why — "who decided this?" must always be
 * answerable (observability skill).
 *
 * A rejection requires a reason: the person is entitled to know why, and an
 * unexplained rejection is unappealable.
 */
export async function decideVerification(
  _prev: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  const id = String(formData.get('verification_id') ?? '');
  const decision = String(formData.get('decision') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();

  if (!id) return { error: 'Missing submission.' };
  if (decision !== 'approve' && decision !== 'reject') return { error: 'Unknown decision.' };
  if (decision === 'reject' && reason.length < 3) {
    return { error: 'Give a reason when rejecting, so the person knows what to fix.' };
  }

  const api = await authedApi();
  const { data, error, response } = await api.POST(
    '/v1/admin/verifications/{verification_id}/decision',
    {
      params: { path: { verification_id: id } },
      body: { decision, reason: reason || undefined },
    },
  );

  if (error) {
    const apiError = asApiError(error);
    return {
      error: messageForError(
        apiError?.code,
        `Could not record the decision (${response?.status}).`,
      ),
    };
  }

  // No revalidatePath: the row updates from the server's answer and stays in
  // place showing the outcome. Re-rendering the queue would drop the decided
  // row (and its confirmation) the moment it leaves this tab. The page is
  // dynamic, so the next visit shows the fresh queue.
  return {
    ok: decision === 'approve' ? 'Approved. The worker is now verified.' : 'Rejected.',
    item: data,
  };
}

/**
 * Fetch a short-lived signed URL for an ID image, on demand.
 *
 * Deliberately a separate action rather than a field on the queue response:
 * ID images are the most sensitive data WERK holds, so they are never loaded
 * eagerly into a list, never cached by the service worker, and every view is
 * audited (privacy-review, rules/web.md).
 */
export async function getIdImageUrl(
  verificationId: string,
): Promise<{ url?: string; expiresAt?: string; error?: string }> {
  const api = await authedApi();
  const { data, error, response } = await api.GET(
    '/v1/admin/verifications/{verification_id}/image',
    { params: { path: { verification_id: verificationId } } },
  );

  if (error || !data) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not open the image (${response?.status}).`),
    };
  }
  return { url: data.url, expiresAt: data.expires_at };
}

/** The next page of the queue, for "Load more". */
export async function loadVerifications(
  status: 'pending' | 'approved' | 'rejected',
  cursor: string,
): Promise<Page<Verification>> {
  const api = await authedApi();
  const { data, error, response } = await api.GET('/v1/admin/verifications', {
    params: { query: { status, cursor } },
  });
  if (error || !data) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not load more (${response?.status}).`),
    };
  }
  return { items: data.items, next_cursor: data.next_cursor };
}
