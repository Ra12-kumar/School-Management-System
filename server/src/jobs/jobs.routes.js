import { Router } from 'express';
import { z } from 'zod';
import { withTenant } from '../db/index.js';
import { requirePermission } from '../middleware/authorize.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { record } from '../modules/audit/audit.service.js';
import { pagination } from '../utils/validation.js';
import { JOBS, periodOf } from './definitions.js';
import { runJob } from './runner.js';
import { today } from '../utils/dates.js';

export const jobRoutes = Router();

jobRoutes.get('/', requirePermission('audit.read'), validate({ query: z.object(pagination) }), async (req, res) => {
  const { schoolId } = req.auth;
  const { page, pageSize } = req.valid.query;
  res.json(
    await withTenant(schoolId, async (tx) => ({
      jobs: Object.entries(JOBS).map(([name, j]) => ({ name, title: j.title, cron: j.cron })),
      items: await tx.jobRun.findMany({ where: { schoolId }, orderBy: { startedAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      total: await tx.jobRun.count({ where: { schoolId } }),
      page,
      pageSize,
    })),
  );
});

// Running by hand gets its own entry in the history. The jobs themselves avoid repeating work.
jobRoutes.post(
  '/:name/run',
  requirePermission('school.update'),
  rateLimit('sensitive', (req) => req.auth.userId),
  validate({ params: z.object({ name: z.enum(Object.keys(JOBS)) }) }),
  async (req, res) => {
    const { auth } = req;
    const { name } = req.valid.params;
    await withTenant(auth.schoolId, (tx) => record(tx, auth, { action: 'job.run_requested', entityType: 'school', entityId: auth.schoolId, metadata: { name } }));
    res.json(await runJob(auth.schoolId, name, `${periodOf(name, today())}/manual/${Date.now()}`));
  },
);
