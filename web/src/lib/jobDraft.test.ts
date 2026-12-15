import { describe, it, expect, beforeEach } from 'vitest';
import {
  DRAFT_KEY,
  clearDraft,
  hasContent,
  pickDraftValues,
  readDraft,
  writeDraft,
} from './jobDraft';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe('job draft', () => {
  beforeEach(() => localStorage.clear());

  it('keeps only the job fields, never anything else in the form', () => {
    const values = pickDraftValues(
      form({ title: 'Waiter', pay: '80', phone: '+233241234567', id_number: 'GHA-1', draft_id: ID }),
    );
    expect(values).toEqual({ title: 'Waiter', pay: '80' });
  });

  it('round-trips through storage', () => {
    writeDraft(localStorage, { id: ID, savedAt: 1, values: { title: 'Waiter', area: 'Adum' } });
    expect(readDraft(localStorage)).toEqual({
      id: ID,
      savedAt: 1,
      values: { title: 'Waiter', area: 'Adum' },
    });
  });

  it('drops unknown keys and junk when reading back', () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ id: ID, savedAt: 1, values: { title: 'X', phone: '+233241234567' } }),
    );
    expect(readDraft(localStorage)?.values).toEqual({ title: 'X' });
    localStorage.setItem(DRAFT_KEY, '{not json');
    expect(readDraft(localStorage)).toBeNull();
  });

  it('does not store a form that only has its defaults', () => {
    expect(hasContent({ slots: '1', pay_unit: 'shift' })).toBe(false);
    writeDraft(localStorage, { id: ID, savedAt: 1, values: { slots: '1', pay_unit: 'shift' } });
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('clears only the draft that was posted', () => {
    writeDraft(localStorage, { id: ID, savedAt: 1, values: { title: 'Waiter' } });
    clearDraft(localStorage, 'another-draft-id');
    expect(readDraft(localStorage)).not.toBeNull();
    clearDraft(localStorage, ID);
    expect(readDraft(localStorage)).toBeNull();
  });

  it('survives storage that throws (private mode, quota)', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    } as unknown as Storage;
    expect(readDraft(broken)).toBeNull();
    expect(writeDraft(broken, { id: ID, savedAt: 1, values: { title: 'X' } })).toBe(false);
    expect(() => clearDraft(broken)).not.toThrow();
  });
});
