import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { app } from './app.js';
import { startScheduler } from './jobs/scheduler.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { assertRestrictedRole, prisma } from './db/index.js';
import { attachRealtime, publish } from './realtime/index.js';
import { redis } from './middleware/rateLimit.js';
import { dispatch } from './modules/notifications/dispatcher.js';
import { onQueued } from './modules/notifications/queue.js';

await assertRestrictedRole();

// Messages are sent soon after the change that caused them. A failure here leaves them queued.
if (!env.RUN_SCHEDULER) onQueued((schoolId) =>
  dispatch(schoolId)
    .then((sent) => sent && publish(schoolId, 'messages'))
    .catch((err) => logger.error({ err: err.message }, 'message dispatch failed')),
);

const server = app.listen(env.PORT, () => logger.info(`API listening on port ${env.PORT}`));
// With Redis, a signal raised on one API server reaches sockets held by the others.
const adapterClients = env.REDIS_URL ? [new Redis(env.REDIS_URL), new Redis(env.REDIS_URL)] : [];
attachRealtime(server, adapterClients.length ? { adapter: createAdapter(...adapterClients) } : {});
const stopScheduler = env.RUN_SCHEDULER ? startScheduler() : null;
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await stopScheduler?.();
    for (const client of adapterClients) client.disconnect();
    await prisma.$disconnect();
    redis?.disconnect();
    process.exit(0);
  });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => shutdown(signal));
