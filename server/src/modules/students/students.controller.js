import { sendFile } from '../../middleware/upload.js';
import { sendReport } from '../../utils/export.js';
import * as service from './students.service.js';

export async function list(req, res) {
  res.json(await service.list(req.auth, req.valid.query));
}
export async function exportList(req, res) {
  const { format, page, pageSize, ...filters } = req.valid.query;
  await sendReport(res, format, {
    title: 'Students',
    subtitle: req.auth.school.name,
    rows: await service.exportRows(req.auth, filters),
    columns: [
      { header: 'Student ID', value: (s) => s.studentCode },
      { header: 'Admission no', value: (s) => s.admissionNo },
      { header: 'Name', value: (s) => s.fullName, width: 30 },
      { header: 'Class', value: (s) => s.enrollment?.schoolClass.name, width: 12 },
      { header: 'Section', value: (s) => s.enrollment?.section.name, width: 10 },
      { header: 'Roll', value: (s) => s.enrollment?.rollNo, width: 8 },
      { header: 'Status', value: (s) => s.status, width: 14 },
    ],
  });
}
export async function profile(req, res) {
  res.json(await service.profile(req.auth, req.valid.params.id));
}
export async function update(req, res) {
  await service.update(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
}
export async function saveGuardian(req, res) {
  await service.saveGuardian(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
}
export async function place(req, res) {
  await service.place(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
}
export async function renumber(req, res) {
  res.json(await service.renumber(req.auth, req.valid.body.sectionId, req.valid.body.academicYearId));
}
export async function promote(req, res) {
  res.json(await service.promote(req.auth, req.valid.body));
}
export async function leave(req, res) {
  await service.leave(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
}
export const addDocument = (ownerKey) => async (req, res) => {
  res.status(201).json(await service.addDocument(req.auth, { [ownerKey]: req.valid.params.id }, req.valid.query.kind, req.upload));
};
export async function downloadDocument(req, res) {
  sendFile(res, await service.downloadDocument(req.auth, req.valid.params.id));
}
export async function verifyDocument(req, res) {
  await service.verifyDocument(req.auth, req.valid.params.id);
  res.status(204).end();
}
export async function removeDocument(req, res) {
  await service.removeDocument(req.auth, req.valid.params.id);
  res.status(204).end();
}
