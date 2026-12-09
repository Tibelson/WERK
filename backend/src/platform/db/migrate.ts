import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { getPool, closePool } from './pool.ts';

/**
 * Migration runner.
 *
 * Deliberately ~80 lines rather than a dependency: migrations here are plain,
 * numbered, append-only SQL files (rules/database.md), and each runs inside a
 * transaction so a half-applied migration is impossible.
 */

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../migrations',
);

async function ensureTable(): Promise<void> {
  await getPool().query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function appliedSet(): Promise<Set<string>> {
  const { rows } = await getPool().query<{ name: string }>('SELECT name FROM schema_migrations');
  return new Set(rows.map((r) => r.name));
}

async function pendingFiles(): Promise<string[]> {
  const all = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const applied = await appliedSet();
  return all.filter((f) => !applied.has(f));
}

export async function up(): Promise<string[]> {
  await ensureTable();
  const pending = await pendingFiles();
  const ran: string[] = [];

  for (const file of pending) {
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      ran.push(file);
      console.log(`  applied ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`  FAILED  ${file}`);
      throw err;
    } finally {
      client.release();
    }
  }
  return ran;
}

export async function status(): Promise<void> {
  await ensureTable();
  const applied = await appliedSet();
  const all = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of all) console.log(`  ${applied.has(f) ? 'applied' : 'PENDING'}  ${f}`);
}

/** Drop everything and re-apply. Tests only — refuses outside test/development. */
export async function reset(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('refusing to reset the database in production');
  }
  await getPool().query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await up();
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const cmd = process.argv[2] ?? 'up';
  const run = cmd === 'status' ? status : cmd === 'reset' ? reset : up;
  run()
    .then(async () => {
      if (cmd !== 'status') console.log('migrations done');
      await closePool();
    })
    .catch(async (err) => {
      console.error(err instanceof Error ? err.message : err);
      await closePool();
      process.exit(1);
    });
}
