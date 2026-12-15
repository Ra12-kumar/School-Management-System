import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { sendReport } from '../../utils/export.js';
import { date, format, id, optional, text } from '../common/schemas.js';
import * as service from './attendance.service.js';

const status = z.enum(['PRESENT', 'ABSENT', 'LATE']);
const range = { from: date.optional(), to: date.optional() };
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Enter a month as YYYY-MM');
const registerBody = z.object({
  sectionId: id,
  date,
  entries: z.array(z.object({ studentId: id, status })).min(1).max(200),
  reason: optional(text(300)),
});
const studentParam = z.object({ studentId: z.uuid() });

const markers = requireAnyPermission(service.MARK, service.MANAGE);
const manage = requirePermission(service.MANAGE);
const viewers = requireAnyPermission(service.MARK, service.MANAGE, 'students.read', 'self.read', 'children.read');

const reportColumns = [
  { header: 'Student', width: 28, value: (r) => r.studentName },
  { header: 'Student ID', width: 16, value: (r) => r.studentCode },
  { header: 'Days', width: 10, value: (r) => r.days },
  { header: 'Present', width: 10, value: (r) => r.present },
  { header: 'Late', width: 10, value: (r) => r.late },
  { header: 'Absent', width: 10, value: (r) => r.absent },
  { header: 'Percentage', width: 12, value: (r) => r.percentage ?? '' },
];

export const attendanceRoutes = Router();

attendanceRoutes.get('/sections', markers, async (req, res) => {
  res.json(await service.mySections(req.auth));
});
attendanceRoutes.get('/register', markers, validate({ query: z.object({ sectionId: id, date }) }), async (req, res) => {
  res.json(await service.register(req.auth, req.valid.query));
});
attendanceRoutes.put('/register', markers, validate({ body: registerBody }), async (req, res) => {
  const { newlyAbsent, ...result } = await service.save(req.auth, req.valid.body);
  res.json(result);
});
attendanceRoutes.get('/students/:studentId', viewers, validate({ params: studentParam, query: z.object(range) }), async (req, res) => {
  res.json(await service.studentRecord(req.auth, req.valid.params.studentId, req.valid.query));
});
attendanceRoutes.get('/reports/section', markers, validate({ query: z.object({ sectionId: id, ...range }) }), async (req, res) => {
  res.json(await service.sectionReport(req.auth, req.valid.query));
});
attendanceRoutes.get('/reports/section/export', markers, validate({ query: z.object({ sectionId: id, format, ...range }) }), async (req, res) => {
  const { format: kind, ...query } = req.valid.query;
  const report = await service.sectionReport(req.auth, query);
  await sendReport(res, kind, { title: 'Attendance', subtitle: report.section, columns: reportColumns, rows: report.items });
});
attendanceRoutes.get('/reports/overview', manage, validate({ query: z.object({ date: date.optional(), month: month.optional() }) }), async (req, res) => {
  res.json(await service.overview(req.auth, req.valid.query));
});
attendanceRoutes.get('/teachers', manage, validate({ query: z.object({ date: date.optional() }) }), async (req, res) => {
  res.json(await service.teacherRegister(req.auth, req.valid.query));
});
attendanceRoutes.put('/teachers', manage, validate({ body: z.object({ date, entries: z.array(z.object({ teacherId: id, status })).min(1).max(500) }) }), async (req, res) => {
  res.json(await service.saveTeachers(req.auth, req.valid.body));
});
attendanceRoutes.get('/reports/teachers', manage, validate({ query: z.object(range) }), async (req, res) => {
  res.json(await service.teacherReport(req.auth, req.valid.query));
});
