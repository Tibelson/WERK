import { withTransaction } from '../platform/db/pool.ts';
import type { Providers } from '../platform/providers/index.ts';
import { logger } from '../platform/log.ts';
import { runScheduledNotifications } from '../modules/notifications/index.ts';

/** No overlapping ticks in one process; database leases protect multiple instances. */
export function startNotificationScheduler(providers: Providers, intervalMs: number) {
  logger.info({ event: 'scheduler.started', intervalMs }, 'Scheduled SMS reminders enabled');
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void>;
  const tick = async () => {
    try {
      const counts = await runScheduledNotifications(
        withTransaction,
        providers,
        () => new Date(),
        () => stopped,
      );
      if (counts.sent || counts.failed || counts.skipped) {
        logger.info({ event: 'scheduler.tick', ...counts }, 'scheduled notifications processed');
      }
    } catch {
      logger.error({ event: 'scheduler.failed' }, 'scheduler tick failed; will retry');
    } finally {
      if (!stopped) {
        timer = setTimeout(() => {
          running = tick();
        }, intervalMs);
        timer.unref();
      }
    }
  };
  running = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
