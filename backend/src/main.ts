import { createApp } from './app.ts';
import { createProviders } from './platform/providers/create.ts';
import { config } from './platform/config.ts';
import { logger } from './platform/log.ts';
import { closePool } from './platform/db/pool.ts';
import { up } from './platform/db/migrate.ts';
import { startNotificationScheduler } from './channels/scheduler.ts';

const c = config();
const providers = createProviders(c);
const app = createApp(providers);

// Apply pending migrations at boot. Fine at this scale and it removes a whole
// class of "works on my machine" — the schema always matches the code.
await up();

const server = app.listen(c.PORT, () => {
  logger.info({ event: 'server.started', port: c.PORT, env: c.NODE_ENV }, 'WERK backend listening');
});
const stopScheduler = c.SCHEDULER_ENABLED
  ? startNotificationScheduler(providers, c.SCHEDULER_INTERVAL_MS)
  : async () => {};

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ event: 'server.stopping', signal }, 'shutting down');
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  await stopScheduler();
  await closed;
  await closePool();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
