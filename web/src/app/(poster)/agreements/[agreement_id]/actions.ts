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
