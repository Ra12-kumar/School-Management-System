// Starts the timetable of jobs. With REDIS_URL the work goes through a BullMQ queue, which spreads
// it between workers; without it the jobs run in this process. Either way job_runs stops repeats.
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import cron from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { activeSchoolIds } from '../db/index.js';
import { dispatch } from '../modules/notifications/dispatcher.js';
import { onQueued } from '../modules/notifications/queue.js';
import { JOBS } from './definitions.js';
import { runDue, runForAllSchools, runJob } from './runner.js';

const QUEUE = 'school-crm';
const TIMEZONE = 'Asia/Kolkata';

function redisBackend() {
  // BullMQ blocks on its connection, so it needs its own with unlimited retries.
  const connection = () => new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const queueConnection = connection();
  const workerConnection = connection();
  const queue = new Queue(QUEUE, {
    connection: queueConnection,
    defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 30_000 }, removeOnComplete: 500, removeOnFail: 1000 },
  });
  const worker = new Worker(
    QUEUE,
    async ({ name, data }) => {
      if (name === 'dispatch') return dispatch(data.schoolId);
      const outcome = await runJob(data.schoolId, name, data.runKey, new Date(data.now));
      if (outcome.failed) throw new Error(`${name} failed`);
      return outcome;
    },
    { connection: workerConnection, concurrency: 4 },
  );
  worker.on('failed', (job, err) => logger.warn({ job: job?.name, err: err.message }, 'queued job failed'));
  return {
    execute: (schoolId, job, runKey, now) => queue.add(job, { schoolId, runKey, now }, { jobId: `${job}|${schoolId}|${runKey}` }),
    send: (schoolId) => queue.add('dispatch', { schoolId }, { removeOnComplete: true, removeOnFail: true }),
    async close() {
      await worker.close();
      await queue.close();
      queueConnection.disconnect();
      workerConnection.disconnect();
    },
  };
}

export function startScheduler() {
  const backend = env.REDIS_URL ? redisBackend() : { execute: runJob, send: dispatch, close: async () => {} };
  const guard = (what, work) => () => work().catch((err) => logger.error({ what, err: err.message }, 'scheduled work failed'));
  const options = { timezone: TIMEZONE, noOverlap: true };

  const tasks = Object.entries(JOBS).map(([name, job]) => cron.schedule(job.cron, guard(name, () => runForAllSchools(name, backend.execute)), options));
  // Retries, and anything queued while no process was listening.
  tasks.push(cron.schedule('* * * * *', guard('dispatch', async () => {
    for (const schoolId of await activeSchoolIds()) await backend.send(schoolId);
  }), options));
  tasks.push(cron.schedule('*/15 * * * *', guard('catch-up', () => runDue(backend.execute)), options));

  // Messages created by the jobs themselves are sent straight away.
  const unlisten = onQueued((schoolId) => backend.send(schoolId).catch((err) => logger.warn({ err: err.message }, 'dispatch not started')));
  guard('catch-up', () => runDue(backend.execute))();
  logger.info({ queue: Boolean(env.REDIS_URL) }, 'scheduler started');

  return async () => {
    unlisten();
    for (const task of tasks) await task.stop();
    await backend.close();
  };
}
