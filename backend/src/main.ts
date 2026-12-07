import { createApp } from './app.ts';
import { createProviders } from './platform/providers/create.ts';
import { config } from './platform/config.ts';
import { logger } from './platform/log.ts';
import { closePool } from './platform/db/pool.ts';
import { up } from './platform/db/migrate.ts';

const c = config();
const app = createApp(createProviders(c));

// Apply pending migrations at boot. Fine at this scale and it removes a whole
// class of "works on my machine" — the schema always matches the code.
await up();

const server = app.listen(c.PORT, () => {
  logger.info({ event: 'server.started', port: c.PORT, env: c.NODE_ENV }, 'WERK backend listening');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ event: 'server.stopping', signal }, 'shutting down');
  server.close();
  await closePool();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
