'use server';

import { revalidatePath } from 'next/cache';
import { asApiError, messageForError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { newIdempotencyKey } from '@/lib/idempotency';

export type AgreementActionState = { error?: string; ok?: string };

/**
 * Confirm the work is done. Completion needs **both** sides, so this records
 * the poster's half; the agreement only completes when the worker confirms too
 * (architecture.md §5).
 */
export async function confirmDone(
  _prev: AgreementActionState,
  formData: FormData,
): Promise<AgreementActionState> {
  const id = String(formData.get('agreement_id') ?? '');
  if (!id) return { error: 'Missing agreement.' };

  const api = await authedApi();
  const { error, response } = await api.POST('/v1/agreements/{agreement_id}/complete', {
    params: {
      path: { agreement_id: id },
      header: { 'Idempotency-Key': newIdempotencyKey() },
    },
  });

  if (error) {
    const apiError = asApiError(error);
    return { error: messageForError(apiError?.code, `Could not confirm (${response?.status}).`) };
  }

  revalidatePath(`/agreements/${id}`);
  return { ok: "Recorded. The worker also needs to confirm before this counts as done." };
}

/**
 * Record a payment.
 *
 * WERK does not move money (research.md §8). This only records that the poster
 * says they paid; the worker separately confirms they received it, and a
 * lasting mismatch opens a `not_paid` report.
 */
export async function markPaid(
  _prev: AgreementActionState,
  formData: FormData,
): Promise<AgreementActionState> {
  const id = String(formData.get('agreement_id') ?? '');
  if (!id) return { error: 'Missing agreement.' };

  const api = await authedApi();
  const { error, response } = await api.POST('/v1/agreements/{agreement_id}/paid', {
    params: {
      path: { agreement_id: id },
      header: { 'Idempotency-Key': newIdempotencyKey() },
    },
    body: { declaration: 'marked_paid' },
  });

  if (error) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not record payment (${response?.status}).`),
    };
  }

  revalidatePath(`/agreements/${id}`);
  return { ok: 'Marked as paid. The worker will confirm they received it.' };
}

export type RatingState = { error?: string; field?: 'stars' | 'comment'; ok?: string };

/**
 * Rate the worker. Unlocked only once both sides confirmed (the server checks
 * this again and answers NOT_COMPLETED otherwise).
 *
 * The idempotency key comes from the form, not from here: it is minted once
 * when the page renders, so a retried or double-submitted rating reuses it and
 * the server returns the first result instead of a second rating.
 */
export async function rateWorker(_prev: RatingState, formData: FormData): Promise<RatingState> {
  const id = String(formData.get('agreement_id') ?? '');
  const key = String(formData.get('idempotency_key') ?? '');
  const stars = Number(formData.get('stars'));
  const comment = String(formData.get('comment') ?? '').trim();

  if (!id || !key) return { error: 'Missing agreement. Reload the page and try again.' };
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return { error: 'Choose from 1 to 5 stars.', field: 'stars' };
  }
  if (comment.length > 500) {
    return { error: 'Keep the comment under 500 characters.', field: 'comment' };
  }

  const api = await authedApi();
  const { error, response } = await api.POST('/v1/agreements/{agreement_id}/ratings', {
    params: { path: { agreement_id: id }, header: { 'Idempotency-Key': key } },
    body: { stars, comment: comment || undefined },
  });

  if (error) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not save the rating (${response?.status}).`),
    };
  }

  revalidatePath(`/agreements/${id}`);
  return { ok: 'Thank you. Your rating is recorded.' };
}
