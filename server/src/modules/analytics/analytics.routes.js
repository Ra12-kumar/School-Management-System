import { Router } from 'express';
import { z } from 'zod';
import { shared } from '../../cache/index.js';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { sendReport } from '../../utils/export.js';
import { date, format, id } from '../common/schemas.js';
import * as service from './analytics.service.js';

const filters = {
  date: date.optional(),
  academicYearId: id.optional(),
  classId: id.optional(),
  sectionId: id.optional(),
};

export const analyticsRoutes = Router();
analyticsRoutes.use(requirePermission('analytics.read'));
analyticsRoutes.get('/dashboard', validate({ query: z.object({ ...filters, paymentStatus: z.enum(['PENDING', 'PARTIAL', 'OVERDUE']).optional() }) }), async (req, res) => {
  // The answer depends only on the school, the filters and whether money is shown.
  const name = `dashboard:${req.auth.permissions.has('fees.reports')}:${JSON.stringify(req.valid.query)}`;
  res.json(await shared(req.auth.schoolId, name, 15, () => service.dashboard(req.auth, req.valid.query)));
});
analyticsRoutes.get('/reports/academic', validate({ query: z.object(filters) }), async (req, res) => {
  res.json(await service.academicReport(req.auth, req.valid.query));
});
analyticsRoutes.get('/reports/academic/export', validate({ query: z.object({ ...filters, format }) }), async (req, res) => {
  const report = await service.academicReport(req.auth, req.valid.query);
  await sendReport(res, req.valid.query.format, {
    title: 'Academic report',
    subtitle: report.year,
    columns: [
      { header: 'Class', value: (r) => r.className },
      { header: 'Section', value: (r) => r.section },
      { header: 'Students', value: (r) => r.students },
      { header: 'Attendance %', value: (r) => r.attendance ?? '' },
      { header: 'Assessed', value: (r) => r.assessed },
      { header: 'Average %', value: (r) => r.average ?? '' },
      { header: 'Passed', value: (r) => r.passed },
    ],
    rows: report.rows,
  });
});
