/**
 * Keyset pagination helpers shared by the module repos.
 *
 * A page position is `(sort column, id)` with the timestamp kept as Postgres
 * text at microsecond precision — a JS Date would truncate to milliseconds and
 * skip or repeat rows that share one. Never OFFSET: an insert between two page
 * requests would shift every later row.
 */

export type PagePosition = { t: string; id: string };

/** Select this alongside `*` so the caller can build the next cursor from the last row. */
export function pageT(column: string, alias = ''): string {
  const col = alias ? `${alias}.${column}` : column;
  return `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS page_t`;
}

/**
 * `(column, id) > / < position`, appending the values to `vals`. `column` and
 * `alias` come from code, never from input.
 */
export function afterPage(
  column: string,
  direction: 'asc' | 'desc',
  pos: PagePosition | null | undefined,
  vals: unknown[],
  alias = '',
): string {
  if (!pos) return 'TRUE';
  const p = alias ? `${alias}.` : '';
  vals.push(pos.t, pos.id);
  const op = direction === 'asc' ? '>' : '<';
  return `(${p}${column}, ${p}id) ${op} ($${vals.length - 1}::timestamptz, $${vals.length}::uuid)`;
}

export type Paged<T> = T & { page_t: string };
