import { describe, it, expect, vi, beforeEach } from 'vitest';

const PATCH = vi.fn();
const DELETE = vi.fn();
const clearSession = vi.fn();
vi.mock('@/lib/api/server', () => ({ authedApi: async () => ({ PATCH, DELETE }) }));
vi.mock('@/lib/auth/session', () => ({ clearSession }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url });
  },
}));

const { updateProfile, deleteAccount } = await import('./actions');

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe('updateProfile', () => {
  beforeEach(() => PATCH.mockReset());

  it('rejects an empty name on the field, without calling the API', async () => {
    const res = await updateProfile(
      {},
      form({ name: '  ', area: 'Adum', was_name: 'A', was_area: 'Adum' }),
    );
    expect(res).toMatchObject({ field: 'name' });
    expect(PATCH).not.toHaveBeenCalled();
  });

  it('sends nothing when nothing changed (the contract needs at least one field)', async () => {
    const res = await updateProfile(
      {},
      form({ name: 'Mensah Ltd', area: 'Adum', was_name: 'Mensah Ltd', was_area: 'Adum' }),
    );
    expect(res.ok).toMatch(/no changes/i);
    expect(PATCH).not.toHaveBeenCalled();
  });

  it('sends only the fields that changed', async () => {
    PATCH.mockResolvedValue({
      data: {
        id: 'u',
        phone: '+233241234567',
        role: 'poster',
        verification_tier: 'phone',
        name: 'Mensah Catering',
        area: 'Adum',
      },
      response: { status: 200 },
    });
    const res = await updateProfile(
      {},
      form({ name: 'Mensah Catering', area: 'Adum', was_name: 'Mensah Ltd', was_area: 'Adum' }),
    );
    expect(PATCH).toHaveBeenCalledWith('/v1/me', { body: { name: 'Mensah Catering' } });
    expect(res.ok).toBe('Saved.');
    expect(res.me?.name).toBe('Mensah Catering');
  });

  it('shows the server error in plain words', async () => {
    PATCH.mockResolvedValue({
      error: { error: { code: 'VALIDATION_FAILED', message: 'x' } },
      response: { status: 400 },
    });
    const res = await updateProfile(
      {},
      form({ name: 'New', area: 'Adum', was_name: 'Old', was_area: 'Adum' }),
    );
    expect(res.error).toBe('Some details need fixing.');
  });
});

describe('deleteAccount', () => {
  beforeEach(() => {
    DELETE.mockReset();
    clearSession.mockReset();
  });

  it('does nothing without the confirm field', async () => {
    const res = await deleteAccount({}, form({}));
    expect(res.error).toMatch(/confirm/i);
    expect(DELETE).not.toHaveBeenCalled();
  });

  it('on 204 clears the session and goes to sign-in with a notice', async () => {
    DELETE.mockResolvedValue({ response: { status: 204 } });
    await expect(deleteAccount({}, form({ confirm: 'delete' }))).rejects.toMatchObject({
      url: '/signin?deleted=1',
    });
    expect(DELETE).toHaveBeenCalledWith('/v1/me');
    expect(clearSession).toHaveBeenCalled();
  });

  it('on 409 ACCOUNT_HAS_ACTIVE_WORK shows the server message and keeps the session', async () => {
    DELETE.mockResolvedValue({
      error: {
        error: {
          code: 'ACCOUNT_HAS_ACTIVE_WORK',
          message: 'Finish or report your accepted jobs before deleting your account.',
        },
      },
      response: { status: 409 },
    });
    const res = await deleteAccount({}, form({ confirm: 'delete' }));
    expect(res.error).toBe('Finish or report your accepted jobs before deleting your account.');
    expect(clearSession).not.toHaveBeenCalled();
  });

  it('any other failure says nothing was deleted', async () => {
    DELETE.mockResolvedValue({ error: {}, response: { status: 500 } });
    const res = await deleteAccount({}, form({ confirm: 'delete' }));
    expect(res.error).toMatch(/Nothing was deleted/);
    expect(clearSession).not.toHaveBeenCalled();
  });
});
