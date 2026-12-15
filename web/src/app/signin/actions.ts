'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { asApiError, messageForError } from '@/lib/api/client';
import { publicApi } from '@/lib/api/server';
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
const DEV_CODE = 'werk_dev_code';
const PENDING_TTL_SECONDS = 10 * 60;

/**
 * This app is the **poster dashboard** (rules/web.md), so a first-time sign-in
 * here creates a poster. Workers use the mobile apps or USSD.
 *
 * Without this the backend defaults new users to `worker`, and the very first
 * thing a poster tries — posting a job — returns 403.
 */
const WEB_SIGNUP_ROLE = 'poster' as const;

export type FormState = { error?: string; field?: string };

export async function requestOtp(_prev: FormState, formData: FormData): Promise<FormState> {
  const raw = String(formData.get('phone') ?? '');
  const phone = normalizePhone(raw);
  if (!phone) {
    return { error: 'Enter a Ghana phone number, e.g. 024 123 4567', field: 'phone' };
  }

  const api = await publicApi();
  const { data, error, response } = await api.POST('/v1/auth/otp/request', { body: { phone } });

  if (error) {
    const apiError = asApiError(error);
    return {
      error: messageForError(apiError?.code, `Could not send the code (${response?.status}).`),
      field: 'phone',
    };
  }

  const jar = await cookies();
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/signin',
    maxAge: PENDING_TTL_SECONDS,
  };
  jar.set(PENDING_PHONE, phone, cookieOpts);

  // The course runs against an SMS sandbox, so no real text arrives. The
  // backend returns `dev_code` outside production only; carrying it through
  // here is what makes the demo completable. Both guards must hold — the field
  // is absent in production *and* we refuse to store it in a production build.
  if (data?.dev_code && process.env.NODE_ENV !== 'production') {
    jar.set(DEV_CODE, data.dev_code, cookieOpts);
  }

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

  const api = await publicApi();
  const { data, error, response } = await api.POST('/v1/auth/otp/verify', {
    // `role` is honoured on first sign-up and ignored afterwards, so an
    // existing worker signing in here keeps their role.
    body: { phone, code, role: WEB_SIGNUP_ROLE },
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
  jar.delete({ name: DEV_CODE, path: '/signin' });
  // Staff land on the queues. The role is only a routing hint here: every
  // admin endpoint re-checks it on the server from the database.
  redirect(data.user?.role === 'admin' ? '/admin/verifications' : '/jobs');
}

/** Read the pending number for display. Returns null when there isn't one. */
export async function getPendingPhone(): Promise<string | null> {
  const jar = await cookies();
  return normalizePhone(jar.get(PENDING_PHONE)?.value ?? '');
}

/**
 * The sandbox code, for the development banner only.
 *
 * Returns null in production regardless of what is in the cookie, so this can
 * never leak into a real build even if something upstream misbehaves.
 */
export async function getDevCode(): Promise<string | null> {
  if (process.env.NODE_ENV === 'production') return null;
  const jar = await cookies();
  const code = jar.get(DEV_CODE)?.value ?? '';
  return /^[0-9]{6}$/.test(code) ? code : null;
}
