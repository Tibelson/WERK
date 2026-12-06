'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { api, asApiError, messageForError } from '@/lib/api/client';
import { setSession } from '@/lib/auth/session';
import { normalizePhone } from '@/lib/phone';

/**
 * Sign-in is the one flow that genuinely cannot work offline, so it says so
 * plainly rather than queueing (auth-otp skill).
 *
 * The phone number is carried between the two steps in a short-lived httpOnly
 * cookie, **not a query string** — a URL ends up in server access logs, browser
 * history and `Referer` headers, and a phone number must not (privacy-review).
 *
 * Validation runs here and again behind the API: client-side checks are for
 * fast feedback, never for trust (rules/web.md).
 */

const PENDING_PHONE = 'werk_pending_phone';
const PENDING_TTL_SECONDS = 10 * 60;

export type FormState = { error?: string; field?: string };

export async function requestOtp(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = String(formData.get('phone') ?? '');
  const phone = normalizePhone(raw);
  if (!phone) {
    return { error: 'Enter a Ghana phone number, e.g. 024 123 4567', field: 'phone' };
  }

  const { error, response } = await api.POST('/v1/auth/otp/request', { body: { phone } });

  if (error) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not send the code (${response?.status}).`),
      field: 'phone',
    };
  }

  const jar = await cookies();
  jar.set(PENDING_PHONE, phone, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/signin',
    maxAge: PENDING_TTL_SECONDS,
  });

  redirect('/signin/code');
}

export async function verifyOtp(_prev: FormState, formData: FormData): Promise<FormState> {
  const jar = await cookies();
  const phone = normalizePhone(jar.get(PENDING_PHONE)?.value ?? '');
  if (!phone) {
    // Cookie expired or the user landed here directly.
    redirect('/signin');
  }

  const code = String(formData.get('code') ?? '').trim();
  if (!/^[0-9]{6}$/.test(code)) {
    return { error: 'Enter the 6-digit code', field: 'code' };
  }

  const { data, error, response } = await api.POST('/v1/auth/otp/verify', {
    body: { phone, code },
  });

  if (error || !data) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not sign you in (${response?.status}).`),
      field: 'code',
    };
  }

  await setSession(data);
  jar.delete({ name: PENDING_PHONE, path: '/signin' });
  redirect('/jobs');
}

/** Read the pending number for display. Returns null when there isn't one. */
export async function getPendingPhone(): Promise<string | null> {
  const jar = await cookies();
  return normalizePhone(jar.get(PENDING_PHONE)?.value ?? '');
}
