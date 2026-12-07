import { z } from 'zod';
import { ValidationFailed } from '../../platform/errors.ts';

/**
 * List pagination for the HTTP channel.
 *
 * Page size is fixed at 20 (openapi.yaml conventions). The cursor is opaque to
 * clients: base64url JSON of a keyset position, never an offset (which skips or
 * repeats rows when something is inserted between pages) and never a client
 * timestamp.
 */
export const PAGE_SIZE = 20;

export type PagePosition = { t: string; id: string };

const shape = z.object({ t: z.string().min(1).max(40), id: z.uuid() });

export function encodePageCursor(p: PagePosition): string {
  return Buffer.from(JSON.stringify(p), 'utf8').toString('base64url');
}

export function decodePageCursor(raw: unknown): PagePosition | null {
  if (raw === undefined || raw === '') return null;
  try {
    return shape.parse(JSON.parse(Buffer.from(String(raw), 'base64url').toString('utf8')));
  } catch {
    throw new ValidationFailed('That page link is not valid. Start from the first page.', 'cursor');
  }
}

/**
 * Fetch one more row than a page: if it exists there is a next page, and the
 * cursor points at the last row actually returned.
 */
export function toPage<T>(rows: T[], position: (row: T) => PagePosition) {
  const items = rows.slice(0, PAGE_SIZE);
  const last = items.at(-1);
  return {
    items,
    next_cursor: rows.length > PAGE_SIZE && last ? encodePageCursor(position(last)) : null,
  };
}
