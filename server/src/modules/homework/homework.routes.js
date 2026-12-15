// Homework and teacher remarks, with a student's performance summary.
import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import { date, id, optional, text } from '../common/schemas.js';
import * as service from './homework.service.js';

const homework = z.object({ sectionId: id, subjectId: id, title: text(160), details: optional(text(2000)), dueDate: date });
const studentParam = z.object({ studentId: z.uuid() });
const manage = requirePermission('homework.manage');
const viewers = requireAnyPermission('homework.manage', 'students.read', 'self.read', 'children.read');

export const homeworkRoutes = Router();
homeworkRoutes.get('/', viewers, validate({ query: z.object({ sectionId: id.optional(), studentId: id.optional() }) }), async (req, res) => {
  res.json(await service.list(req.auth, req.valid.query));
});
homeworkRoutes.post('/', manage, validate({ body: homework }), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.valid.body));
});
homeworkRoutes.delete('/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.remove(req.auth, req.valid.params.id);
  res.status(204).end();
});

export const performanceRoutes = Router();
performanceRoutes.get('/students/:studentId', viewers, validate({ params: studentParam }), async (req, res) => {
  res.json(await service.performance(req.auth, req.valid.params.studentId));
});
performanceRoutes.post(
  '/students/:studentId/remarks',
  requireAnyPermission('marks.enter', 'attendance.mark', 'students.manage'),
  validate({ params: studentParam, body: z.object({ text: text(1000) }) }),
  async (req, res) => {
    res.status(201).json(await service.addRemark(req.auth, req.valid.params.studentId, req.valid.body));
  },
);
