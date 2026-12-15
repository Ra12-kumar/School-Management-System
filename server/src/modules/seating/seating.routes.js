import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authorize.js';
import { sendFile } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import { date, id, ids, int } from '../common/schemas.js';
import * as service from './seating.service.js';

const plan = z.object({
  examId: id,
  date,
  classroomIds: ids(100),
  sectionIds: ids(100).optional(),
  strategy: z.enum(['CLASS_WISE', 'SECTION_WISE', 'MIXED', 'ALTERNATE_ROLL', 'CUSTOM']),
  perBench: int(1, 6),
  sectionOrder: z.array(id).max(100).optional(),
});
const move = z.object({ studentId: id, classroomId: id, benchNo: int(1, 1000), seatNo: int(1, 6) });

export const seatingRoutes = Router();
seatingRoutes.use(requirePermission('exams.manage'));

seatingRoutes.get('/rooms', async (req, res) => {
  res.json(await service.rooms(req.auth));
});
seatingRoutes.get('/plans', validate({ query: z.object({ examId: id.optional() }) }), async (req, res) => {
  res.json(await service.list(req.auth, req.valid.query));
});
seatingRoutes.post('/plans', validate({ body: plan }), async (req, res) => {
  res.status(201).json(await service.generate(req.auth, req.valid.body));
});
seatingRoutes.get('/plans/:id', validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.get(req.auth, req.valid.params.id));
});
seatingRoutes.post('/plans/:id/move', validate({ params: uuidParam, body: move }), async (req, res) => {
  res.json(await service.move(req.auth, req.valid.params.id, req.valid.body));
});
seatingRoutes.post('/plans/:id/publish', validate({ params: uuidParam }), async (req, res) => {
  await service.setPublished(req.auth, req.valid.params.id, true);
  res.status(204).end();
});
seatingRoutes.post('/plans/:id/withdraw', validate({ params: uuidParam }), async (req, res) => {
  await service.setPublished(req.auth, req.valid.params.id, false);
  res.status(204).end();
});
seatingRoutes.delete('/plans/:id', validate({ params: uuidParam }), async (req, res) => {
  await service.remove(req.auth, req.valid.params.id);
  res.status(204).end();
});
seatingRoutes.get('/plans/:id/pdf', validate({ params: uuidParam }), async (req, res) => {
  sendFile(res, await service.pdf(req.auth, req.valid.params.id));
});
