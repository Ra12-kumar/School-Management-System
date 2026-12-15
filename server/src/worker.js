// Background process: scheduled jobs and message retries. Run it beside the API.
import { logger } from './config/logger.js';
import { assertRestrictedRole, prisma } from './db/index.js';
import { startScheduler } from './jobs/scheduler.js';

await assertRestrictedRole();
const stop = startScheduler();

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'worker shutting down');
  setTimeout(() => process.exit(1), 20_000).unref();
  await stop();
  await prisma.$disconnect();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => shutdown(signal));
