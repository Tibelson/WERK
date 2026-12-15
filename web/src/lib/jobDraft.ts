/**
 * The "Post a job" draft, kept on this device so a dropped connection or a
 * closed tab does not lose what the poster typed (architecture.md §8.3).
 *
 * Only the job's own fields are stored: never a phone number, an ID or a token
 * (privacy-review). It lives in localStorage, which is readable by any script on
 * the page — acceptable for a job ad that becomes public anyway, and the reason
 * nothing else may go in here.
 */

export const DRAFT_KEY = 'werk.jobDraft.v1';
/** Set by the server action on a successful post, read once by `DraftCleanup`. */
export const POSTED_COOKIE = 'werk_posted_draft';

export const DRAFT_FIELDS = [
  'title',
  'category',
  'description',
  'area',
  'landmark',
  'starts_at',
  'pay',
  'pay_unit',
  'slots',
  'requires_verified_worker',
] as const;

export type DraftField = (typeof DRAFT_FIELDS)[number];
export type JobDraft = {
  id: string;
  savedAt: number;
  values: Partial<Record<DraftField, string>>;
};

const MAX_FIELD = 2000;
const ID_RE = /^[a-z0-9-]{8,40}$/;

export function isDraftId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

export function newDraftId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The allow-listed job fields from the form; anything else is ignored. */
export function pickDraftValues(form: FormData): JobDraft['values'] {
  const values: JobDraft['values'] = {};
  for (const name of DRAFT_FIELDS) {
    const v = form.get(name);
    if (typeof v === 'string' && v !== '') values[name] = v.slice(0, MAX_FIELD);
  }
  return values;
}

export function hasContent(values: JobDraft['values']): boolean {
  // The defaults alone (1 slot, paid per shift) are not a draft.
  return DRAFT_FIELDS.some(
    (k) =>
      values[k] !== undefined &&
      !(k === 'slots' && values[k] === '1') &&
      !(k === 'pay_unit' && values[k] === 'shift'),
  );
}

export function readDraft(storage: Storage | undefined): JobDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<JobDraft>;
    if (!isDraftId(parsed.id) || typeof parsed.values !== 'object' || !parsed.values) return null;
    const values: JobDraft['values'] = {};
    for (const k of DRAFT_FIELDS) {
      const v = (parsed.values as Record<string, unknown>)[k];
      if (typeof v === 'string') values[k] = v.slice(0, MAX_FIELD);
    }
    return { id: parsed.id, savedAt: Number(parsed.savedAt) || 0, values };
  } catch {
    return null;
  }
}

/** Returns false when storage is full, disabled or private-mode restricted. */
export function writeDraft(storage: Storage | undefined, draft: JobDraft): boolean {
  if (!storage) return false;
  try {
    if (!hasContent(draft.values)) storage.removeItem(DRAFT_KEY);
    else storage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Clear the draft; with `onlyId`, only if it is still that draft. */
export function clearDraft(storage: Storage | undefined, onlyId?: string): void {
  if (!storage) return;
  try {
    if (onlyId && readDraft(storage)?.id !== onlyId) return;
    storage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}
