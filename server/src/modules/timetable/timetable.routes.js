import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import { crudRouter } from '../common/crud.js';
import { id, int, optional, patch, text } from '../common/schemas.js';
import * as service from './timetable.service.js';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM');
const period = z.object({ name: text(40), startTime: time, endTime: time, isBreak: z.boolean().default(false) });
const draft = z.object({ sectionId: id, academicYearId: id, workingDays: z.array(int(1, 7)).min(1).max(7).optional() });
const entry = z.object({ day: int(1, 7), periodId: id, subjectId: id, teacherId: optional(id), classroomId: optional(id) });
const entryParams = z.object({ id: z.uuid(), entryId: z.uuid() });
const manage = requirePermission(service.MANAGE);

export const timetableRoutes = Router();

timetableRoutes.get('/mine', async (req, res) => {
  res.json(await service.mine(req.auth));
});
timetableRoutes.use('/periods', crudRouter({
  model: 'period', entity: 'period', label: 'Period', read: service.MANAGE, manage: service.MANAGE,
  create: period, update: patch(period), prepare: service.preparePeriod, orderBy: { startTime: 'asc' },
}));
timetableRoutes.get('/', manage, validate({ query: z.object({ sectionId: id.optional(), academicYearId: id.optional() }) }), async (req, res) => {
  res.json(await service.list(req.auth, req.valid.query));
});
timetableRoutes.post('/', manage, validate({ body: draft }), async (req, res) => {
  res.status(201).json(await service.createDraft(req.auth, req.valid.body));
});
timetableRoutes.get('/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.get(req.auth, req.valid.params.id));
});
timetableRoutes.put('/:id/entries', manage, validate({ params: uuidParam, body: entry }), async (req, res) => {
  res.json(await service.putEntry(req.auth, req.valid.params.id, req.valid.body));
});
timetableRoutes.delete('/:id/entries/:entryId', manage, validate({ params: entryParams }), async (req, res) => {
  await service.removeEntry(req.auth, req.valid.params.id, req.valid.params.entryId);
  res.status(204).end();
});
timetableRoutes.post('/:id/publish', manage, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.publish(req.auth, req.valid.params.id));
});
timetableRoutes.delete('/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.removeDraft(req.auth, req.valid.params.id);
  res.status(204).end();
});
