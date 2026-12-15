import { sendReport } from '../../utils/export.js';
import * as service from './admissions.service.js';

export async function list(req, res) {
  res.json(await service.list(req.auth, req.valid.query));
}
export async function get(req, res) {
  res.json(await service.get(req.auth, req.valid.params.id));
}
export async function create(req, res) {
  res.status(201).json(await service.create(req.auth, req.valid.body));
}
export async function update(req, res) {
  res.json(await service.update(req.auth, req.valid.params.id, req.valid.body));
}
export async function transition(req, res) {
  res.json(await service.transition(req.auth, req.valid.params.id, req.valid.body));
}
export async function enroll(req, res) {
  res.status(201).json(await service.enroll(req.auth, req.valid.params.id, req.valid.body));
}
export async function exportList(req, res) {
  const { format, page, pageSize, ...filters } = req.valid.query;
  await sendReport(res, format, {
    title: 'Admissions',
    subtitle: req.auth.school.name,
    rows: await service.all(req.auth, filters),
    columns: [
      { header: 'Application', value: (a) => a.applicationNo },
      { header: 'Student', value: (a) => a.studentName, width: 30 },
      { header: 'Class', value: (a) => a.schoolClass.name, width: 12 },
      { header: 'Year', value: (a) => a.academicYear.name, width: 12 },
      { header: 'Status', value: (a) => a.status, width: 16 },
      { header: 'Parent phone', value: (a) => a.parentPhone },
      { header: 'Received', value: (a) => a.createdAt.toISOString().slice(0, 10), width: 14 },
    ],
  });
}
