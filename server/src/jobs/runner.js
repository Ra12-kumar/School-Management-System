// Runs jobs at most once per school and period, with history. Safe with several workers:
// the database decides who gets to run.
import { logger } from '../config/logger.js';
import { activeSchoolIds, withTenant } from '../db/index.js';
import { today } from '../utils/dates.js';
import { JOBS, periodOf } from './definitions.js';

export const MAX_ATTEMPTS = 3;
const STALE_MS = 30 * 60_000;

// Returns the run row id if this process may run it now.
async function claim(schoolId, job, runKey) {
  try {
    return await withTenant(schoolId, async (tx) => {
      const found = await tx.jobRun.findUnique({ where: { schoolId_job_runKey: { schoolId, job, runKey } } });
      if (!found) return (await tx.jobRun.create({ data: { schoolId, job, runKey, status: 'RUNNING' } })).id;
      const stale = found.status === 'RUNNING' && Date.now() - found.startedAt.getTime() > STALE_MS;
      if (!(found.status === 'FAILED' || stale) || found.attempts >= MAX_ATTEMPTS) return null;
      const { count } = await tx.jobRun.updateMany({
        where: { id: found.id, attempts: found.attempts },
        data: { status: 'RUNNING', attempts: { increment: 1 }, startedAt: new Date(), error: null },
      });
      return count ? found.id : null;
    });
  } catch (err) {
    // Another worker created the row between the look and the insert.
    if (err.code === 'P2002') return null;
    throw err;
  }
}

export async function runJob(schoolId, job, runKey, now = today()) {
  const id = await claim(schoolId, job, runKey);
  if (!id) return { skipped: true };
  try {
    const result = await withTenant(
      schoolId,
      async (tx) => {
        const out = await JOBS[job].run(tx, schoolId, now);
        await tx.jobRun.update({ where: { id }, data: { status: 'SUCCEEDED', finishedAt: new Date(), result: out } });
        return out;
      },
      { timeout: 5 * 60_000 },
    );
    return { result };
  } catch (err) {
    logger.error({ job, school: schoolId, err: err.message }, 'job failed');
    await withTenant(schoolId, (tx) =>
      tx.jobRun.update({ where: { id }, data: { status: 'FAILED', finishedAt: new Date(), error: String(err.message).slice(0, 300) } }),
    );
    return { failed: true };
  }
}

export async function runForAllSchools(job, execute = runJob) {
  const now = today();
  for (const schoolId of await activeSchoolIds()) {
    try {
      await execute(schoolId, job, periodOf(job, now), now);
    } catch (err) {
      // One school's fault must not stop the rest.
      logger.error({ job, school: schoolId, err: err.message }, 'job could not start');
    }
  }
}

const hourInIndia = () => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));

// Catches up after downtime and retries failures. Already finished runs are skipped.
export async function runDue(execute) {
  const hour = hourInIndia();
  for (const [name, job] of Object.entries(JOBS)) {
    if (hour >= job.hour) await runForAllSchools(name, execute);
  }
}
