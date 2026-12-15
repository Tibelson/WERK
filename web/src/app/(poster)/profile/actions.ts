'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { asApiError, messageForError, type Me, type Schemas } from '@/lib/api/client';
import { authedApi } from '@/lib/api/server';
import { clearSession } from '@/lib/auth/session';

export type ProfileState = {
  error?: string;
  field?: 'name' | 'area';
  ok?: string;
  me?: Me;
};

const LIMIT = 80;

/**
 * Save the poster's name and area. Only fields that changed are sent — the
 * contract treats every field as optional and changes only what is present.
 * Phone and role are not editable here, by contract.
 */
export async function updateProfile(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const name = String(formData.get('name') ?? '').trim();
  const area = String(formData.get('area') ?? '').trim();
  const was = {
    name: String(formData.get('was_name') ?? ''),
    area: String(formData.get('was_area') ?? ''),
  };

  if (!name) return { error: 'Enter the name workers will see.', field: 'name' };
  if (name.length > LIMIT)
    return { error: `Keep the name under ${LIMIT} characters.`, field: 'name' };
  if (!area) return { error: 'Enter your area, e.g. Adum.', field: 'area' };
  if (area.length > LIMIT)
    return { error: `Keep the area under ${LIMIT} characters.`, field: 'area' };

  const body: Schemas['MeUpdate'] = {};
  if (name !== was.name) body.name = name;
  if (area !== was.area) body.area = area;
  if (Object.keys(body).length === 0) return { ok: 'Nothing to save — no changes.' };

  const api = await authedApi();
  const { data, error, response } = await api.PATCH('/v1/me', { body });
  if (error || !data) {
    return {
      error: messageForError(asApiError(error)?.code, `Could not save (${response?.status}).`),
    };
  }

  revalidatePath('/profile');
  return { ok: 'Saved.', me: data };
}

export type DeleteAccountState = { error?: string };

/**
 * Erase the account (`DELETE /v1/me`, Act 843 right to erasure).
 *
 * 204: the server has already revoked every token, so the cookies are cleared
 * here and the poster lands on sign-in with a notice. 409
 * `ACCOUNT_HAS_ACTIVE_WORK`: the server's sentence says what to finish first,
 * so it is shown as-is (with our own copy as the fallback).
 */
export async function deleteAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  if (formData.get('confirm') !== 'delete') {
    return { error: 'Confirm that you want to delete your account.' };
  }

  const api = await authedApi();
  const { error, response } = await api.DELETE('/v1/me');

  if (response?.status === 204) {
    await clearSession();
    redirect('/signin?deleted=1');
  }

  const apiError = asApiError(error);
  if (apiError?.code === 'ACCOUNT_HAS_ACTIVE_WORK') {
    return { error: apiError.message || messageForError(apiError.code) };
  }
  return {
    error: messageForError(
      apiError?.code,
      `Could not delete your account (${response?.status ?? 'no response'}). Nothing was deleted.`,
    ),
  };
}
