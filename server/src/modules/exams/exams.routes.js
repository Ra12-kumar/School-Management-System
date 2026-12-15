import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { sendFile } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import { date, id, int, optional, text } from '../common/schemas.js';
import * as service from './exams.service.js';

const marks = z.coerce.number().min(0).max(9999).multipleOf(0.01);
const exam = z.object({
  academicYearId: id,
  name: text(120),
  passPercent: int(0, 100).default(33),
  grading: z.array(z.object({ grade: text(10), minPercent: z.number().min(0).max(100) })).min(1).max(20).optional(),
});
const paper = z.object({
  classId: id,
  subjectId: id,
  date,
  startTime: optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM')),
  maxMarks: marks.refine((v) => v > 0, 'Enter the maximum marks'),
});
const entries = z.object({
  entries: z
    .array(z.object({ studentId: id, marks: marks.nullable().optional(), absent: z.boolean().default(false), remark: optional(text(300)) }))
    .min(1)
    .max(200),
});
const paperParams = z.object({ id: z.uuid(), paperId: z.uuid() });
const sheetParams = z.object({ paperId: z.uuid(), sectionId: z.uuid() });
const studentParam = z.object({ studentId: z.uuid() });

const manage = requirePermission(service.MANAGE);
const staff = requireAnyPermission(service.MANAGE, service.ENTER);
const viewers = requireAnyPermission(service.MANAGE, service.ENTER, 'students.read', 'self.read', 'children.read');

export const examRoutes = Router();

examRoutes.get('/', staff, async (req, res) => {
  res.json(await service.list(req.auth));
});
examRoutes.post('/', manage, validate({ body: exam }), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.valid.body));
});
examRoutes.get('/students/:studentId', viewers, validate({ params: studentParam }), async (req, res) => {
  res.json(await service.forStudent(req.auth, req.valid.params.studentId));
});
examRoutes.get('/report-cards/:id/pdf', viewers, validate({ params: uuidParam }), async (req, res) => {
  sendFile(res, await service.reportCardPdf(req.auth, req.valid.params.id));
});
examRoutes.get('/sheets/:paperId/:sectionId', staff, validate({ params: sheetParams }), async (req, res) => {
  res.json(await service.sheet(req.auth, req.valid.params.paperId, req.valid.params.sectionId));
});
examRoutes.put('/sheets/:paperId/:sectionId', staff, validate({ params: sheetParams, body: entries }), async (req, res) => {
  res.json(await service.saveMarks(req.auth, req.valid.params.paperId, req.valid.params.sectionId, req.valid.body));
});
examRoutes.post('/sheets/:paperId/:sectionId/submit', staff, validate({ params: sheetParams }), async (req, res) => {
  await service.submit(req.auth, req.valid.params.paperId, req.valid.params.sectionId);
  res.status(204).end();
});
examRoutes.post('/sheets/:paperId/:sectionId/reopen', manage, validate({ params: sheetParams }), async (req, res) => {
  await service.reopen(req.auth, req.valid.params.paperId, req.valid.params.sectionId);
  res.status(204).end();
});
examRoutes.get('/:id', staff, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.get(req.auth, req.valid.params.id));
});
examRoutes.get('/:id/sheets', staff, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.sheets(req.auth, req.valid.params.id));
});
examRoutes.post('/:id/subjects', manage, validate({ params: uuidParam, body: paper }), async (req, res) => {
  res.status(201).json(await service.addPaper(req.auth, req.valid.params.id, req.valid.body));
});
examRoutes.delete('/:id/subjects/:paperId', manage, validate({ params: paperParams }), async (req, res) => {
  await service.removePaper(req.auth, req.valid.params.id, req.valid.params.paperId);
  res.status(204).end();
});
examRoutes.post('/:id/publish', manage, validate({ params: uuidParam }), async (req, res) => {
  const { studentIds, ...result } = await service.publish(req.auth, req.valid.params.id);
  res.json(result);
});
examRoutes.post('/:id/withdraw', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.withdraw(req.auth, req.valid.params.id);
  res.status(204).end();
});
examRoutes.get('/:id/results', staff, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.results(req.auth, req.valid.params.id));
});
