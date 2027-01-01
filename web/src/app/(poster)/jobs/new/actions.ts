'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { asApiError, messageForError } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { cookies } from 'next/headers';
import { parseCedisToPesewas } from '@/lib/money';
import { POSTED_COOKIE, isDraftId } from '@/lib/jobDraft';
import { CATEGORIES, PAY_UNITS, type Category, type PayUnit } from './fields';

export type JobFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

/**
 * Create a job.
 *
 * Validates here as well as on the server behind the API. Client-side
 * validation is for fast feedback; the authoritative check is the server's, and
 * its field errors are shown inline (rules/web.md).
 *
 * No Idempotency-Key: posting a job is not reachable from offline sync, so it
 * does not carry one. Accepting an applicant does.
 */
export async function createJob(
  _prev: JobFormState,
  formData: FormData,
): Promise<JobFormState> {
  const get = (k: string) => String(formData.get(k) ?? '').trim();
  const values = {
    title: get('title'),
    category: get('category'),
    pay: get('pay'),
    pay_unit: get('pay_unit'),
    area: get('area'),
    landmark: get('landmark'),
    starts_at: get('starts_at'),
    slots: get('slots'),
    description: get('description'),
  };

  const fieldErrors: Record<string, string> = {};

  if (values.title.length < 3) fieldErrors.title = 'Give the job a short title.';
  if (!CATEGORIES.includes(values.category as Category)) {
    fieldErrors.category = 'Choose the kind of work.';
  }

  const pesewas = parseCedisToPesewas(values.pay);
  if (pesewas === null) fieldErrors.pay = 'Enter the pay, e.g. 80 or 80.50.';
  else if (pesewas === 0) fieldErrors.pay = 'Pay must be more than zero.';

  if (!PAY_UNITS.includes(values.pay_unit as PayUnit)) fieldErrors.pay_unit = 'Choose a pay unit.';
  if (values.area.length < 2) fieldErrors.area = 'Where is the work?';

  const slots = Number(values.slots);
  if (!Number.isInteger(slots) || slots < 1) fieldErrors.slots = 'How many workers do you need?';

  // datetime-local gives a wall-clock string with no zone. Treat it as Accra
  // time (UTC+0, no DST) rather than the server's zone, which could be anything.
  let startsAtIso = '';
  if (!values.starts_at) {
    fieldErrors.starts_at = 'When does it start?';
  } else {
    const parsed = new Date(`${values.starts_at}:00Z`);
    if (Number.isNaN(parsed.getTime())) fieldErrors.starts_at = 'That date is not valid.';
    else startsAtIso = parsed.toISOString();
  }

  if (Object.keys(fieldErrors).length > 0) return { fieldErrors, values };

  const api = await authedApi();
  const { data, error, response } = await api.POST('/v1/jobs', {
    body: {
      title: values.title,
      category: values.category as Category,
      pay_amount_pesewas: pesewas!,
      pay_unit: values.pay_unit as PayUnit,
      area: values.area,
      landmark: values.landmark || undefined,
      starts_at: startsAtIso,
      slots,
      description: values.description || undefined,
      // Architecture §9: tier-2 verification is what lets a poster insist on a
      // verified worker. Sent explicitly rather than relying on the schema
      // default, so the poster's choice is always on the wire.
      requires_verified_worker: formData.get('requires_verified_worker') === 'on',
    },
  });

  if (error || !data) {
    const apiError = asApiError(error);
    // Surface a server field error against the field it belongs to.
    if (apiError?.field) {
      return { fieldErrors: { [apiError.field]: apiError.message }, values };
    }
    return {
      error: messageForError(apiError?.code, `Could not post the job (${response?.status}).`),
      values,
    };
  }

  // Tell the browser which on-device draft this post came from, so it can be
  // cleared (DraftCleanup). Readable by script on purpose; it holds a random id.
  const draftId = formData.get('draft_id');
  if (isDraftId(draftId)) {
    (await cookies()).set(POSTED_COOKIE, draftId, {
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 120,
    });
  }

  revalidatePath('/jobs');
  redirect(`/jobs/${data.id}`);
}
