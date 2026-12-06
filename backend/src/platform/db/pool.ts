import pg from 'pg';
import { config } from '../config.ts';

/**
 * The connection pool and the transaction helper.
 *
 * Only a module's `repo.ts` may import this (enforced by dependency-cruiser).
 * Use cases receive a `Tx` and never reach for the pool themselves.
 */

// bigint arrives from pg as a string to avoid precision loss. Money is integer
// pesewas and always well inside Number.MAX_SAFE_INTEGER, so parse it back —
// otherwise every pay figure would silently become a string.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));
// numeric(2,1) for ratings — safe to read as a number.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => Number(v));

export type Queryable = Pick<pg.PoolClient, 'query'>;
export type Tx = Queryable;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  pool ??= new pg.Pool({
    connectionString: config().DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = null;
}

/** Run `fn` inside one transaction. Rolls back on any throw. */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** A single query outside a transaction. */
export function query<R extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  values?: unknown[],
): Promise<pg.QueryResult<R>> {
  return getPool().query<R>(text, values);
}
