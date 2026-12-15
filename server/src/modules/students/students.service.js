import { withTenant } from '../../db/index.js';
import { newStorageKey, storage } from '../../storage/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { revokeSessions } from '../auth/auth.repository.js';
import { requireStudentAccess, studentScope, visibleStudent } from './students.access.js';
import { lockSection, nextRollNo, placeStudent } from './students.enrollment.js';
import * as repo from './students.repository.js';

// The row for the requested year, else the current year, else the latest.
const presentRow = (yearId) => ({ enrollments, ...student }) => ({
  ...student,
  enrollment: enrollments.find((e) => (yearId ? e.academicYearId === yearId : e.academicYear.isCurrent)) ?? enrollments[0] ?? null,
});

export async function list(auth, { page, pageSize, ...filters }) {
  requireStudentAccess(auth);
  return withTenant(auth.schoolId, async (tx) => {
    const w = repo.where(auth.schoolId, await studentScope(tx, auth), filters);
    const items = await repo.list(tx, w, (page - 1) * pageSize, pageSize);
    return { items: items.map(presentRow(filters.academicYearId)), total: await repo.count(tx, w), page, pageSize };
  });
}

export async function exportRows(auth, filters) {
  requireStudentAccess(auth);
  return withTenant(auth.schoolId, async (tx) => {
    const w = repo.where(auth.schoolId, await studentScope(tx, auth), filters);
    return (await repo.list(tx, w, 0, 10_000)).map(presentRow(filters.academicYearId));
  });
}

export async function profile(auth, id) {
  requireStudentAccess(auth);
  return withTenant(auth.schoolId, async (tx) => {
    const { documents, parentStudentLinks, userId, ...student } = await visibleStudent(tx, auth, id, { include: repo.profileInclude });
    const manage = auth.permissions.has('students.manage');
    const own = userId === auth.userId || parentStudentLinks.some((l) => l.parent.userId === auth.userId);
    return {
      ...student,
      hasAccount: Boolean(userId),
      // Documents and parent contacts are for managers and the family, not every teacher.
      documents: manage || own ? documents.map(({ storageKey, ...d }) => d) : [],
      parents: manage ? parentStudentLinks.map((l) => ({ id: l.parentId, ...l.parent.user })) : [],
    };
  });
}

const audit = (tx, auth, action, id, metadata) => record(tx, auth, { action: `student.${action}`, entityType: 'student', entityId: id, metadata });

export const update = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    await visibleStudent(tx, auth, id);
    await tx.student.update({ where: { id }, data });
    await audit(tx, auth, 'updated', id, { fields: Object.keys(data) });
  });

export const saveGuardian = (auth, studentId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await visibleStudent(tx, auth, studentId);
    if (data.isPrimary) await tx.studentGuardian.updateMany({ where: { schoolId, studentId }, data: { isPrimary: false } });
    await tx.studentGuardian.upsert({
      where: { schoolId_studentId_relation: { schoolId, studentId, relation: data.relation } },
      create: { ...data, schoolId, studentId },
      update: data,
    });
    await audit(tx, auth, 'guardian_saved', studentId, { relation: data.relation });
  });

async function sectionOf(tx, auth, id) {
  const section = await tx.section.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } } });
  if (!section) throw badRequest('That section does not exist');
  return section;
}

// Section assignment, transfer between sections and roll number changes within one year.
export const place = (auth, id, { academicYearId, sectionId, rollNo }) =>
  withTenant(auth.schoolId, async (tx) => {
    const student = await visibleStudent(tx, auth, id);
    if (student.status !== 'ACTIVE') throw conflict('This student has left. Use readmission to bring them back.');
    const section = await sectionOf(tx, auth, sectionId);
    const before = await tx.enrollment.findUnique({
      where: { schoolId_studentId_academicYearId: { schoolId: auth.schoolId, studentId: id, academicYearId } },
    });
    const after = await placeStudent(tx, auth, { studentId: id, academicYearId, section, rollNo });
    await audit(tx, auth, 'placed', id, {
      from: before && { sectionId: before.sectionId, rollNo: before.rollNo },
      to: { sectionId, rollNo: after.rollNo },
    });
  });

// Numbers a section 1..n in name order. Two passes avoid colliding with the unique constraint.
export const renumber = (auth, sectionId, academicYearId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await sectionOf(tx, auth, sectionId);
    await lockSection(tx, schoolId, sectionId);
    const rows = await tx.enrollment.findMany({
      where: { schoolId, sectionId, academicYearId },
      orderBy: [{ student: { fullName: 'asc' } }, { id: 'asc' }],
      select: { id: true },
    });
    const offset = await nextRollNo(tx, schoolId, academicYearId, sectionId);
    for (const [i, row] of rows.entries()) await tx.enrollment.update({ where: { id: row.id }, data: { rollNo: offset + rows.length + i } });
    for (const [i, row] of rows.entries()) await tx.enrollment.update({ where: { id: row.id }, data: { rollNo: i + 1 } });
    await record(tx, auth, { action: 'student.roll_numbers_assigned', entityType: 'section', entityId: sectionId, metadata: { count: rows.length } });
    return { count: rows.length };
  });

export const promote = (auth, { fromYearId, toYearId, studentIds, outcome, toSectionId }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (fromYearId === toYearId) throw badRequest('Choose a different year to promote into');
    const passOut = outcome === 'PASSED_OUT';
    if (!passOut && !toSectionId) throw badRequest('Choose the section to move into');
    const section = passOut ? null : await sectionOf(tx, auth, toSectionId);
    if (!passOut && !(await tx.academicYear.findUnique({ where: { schoolId_id: { schoolId, id: toYearId } } }))) {
      throw badRequest('That academic year does not exist');
    }

    const current = await tx.enrollment.findMany({
      where: { schoolId, academicYearId: fromYearId, studentId: { in: studentIds }, status: 'ENROLLED' },
      orderBy: { rollNo: 'asc' },
    });
    if (current.length !== studentIds.length) throw conflict('Some of these students are not enrolled in the source year, or were already promoted');

    for (const enrollment of current) {
      await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: passOut ? 'COMPLETED' : outcome } });
      if (passOut) await tx.student.update({ where: { id: enrollment.studentId }, data: { status: 'PASSED_OUT' } });
      else await placeStudent(tx, auth, { studentId: enrollment.studentId, academicYearId: toYearId, section });
    }
    await record(tx, auth, { action: 'student.promotion', entityType: 'academic_year', entityId: fromYearId, metadata: { outcome, count: current.length } });
    return { count: current.length };
  });

export const leave = (auth, id, { status, note }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const student = await visibleStudent(tx, auth, id);
    if (student.status !== 'ACTIVE') throw conflict('This student has already left');
    await tx.student.update({ where: { id }, data: { status } });
    await tx.enrollment.updateMany({ where: { schoolId, studentId: id, status: 'ENROLLED' }, data: { status } });
    if (student.userId) await revokeSessions(tx, schoolId, { userId: student.userId });
    await audit(tx, auth, status.toLowerCase(), id, { note });
  });

// ---------- documents ----------
// The owner is a student (students.manage) or an admission application (admissions.manage).
async function documentOwner(tx, auth, { studentId, admissionId }) {
  if (studentId) {
    if (!auth.permissions.has('students.manage')) throw forbidden();
    await visibleStudent(tx, auth, studentId);
  } else {
    if (!auth.permissions.has('admissions.manage')) throw forbidden();
    const found = await tx.admission.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id: admissionId } } });
    if (!found) throw notFound('Admission');
  }
}

export async function addDocument(auth, owner, kind, file) {
  await withTenant(auth.schoolId, (tx) => documentOwner(tx, auth, owner));
  const storageKey = newStorageKey(auth.schoolId, 'documents', file.extension);
  await storage.put(storageKey, file.body, file.mimeType);
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      const { storageKey: _omitted, ...row } = await tx.document.create({
        data: { ...owner, schoolId: auth.schoolId, kind, fileName: file.fileName, mimeType: file.mimeType, size: file.size, storageKey, uploadedBy: auth.userId },
      });
      await record(tx, auth, { action: 'document.uploaded', entityType: 'document', entityId: row.id, metadata: { kind } });
      return row;
    });
  } catch (err) {
    await storage.delete(storageKey);
    throw err;
  }
}

async function findDocument(tx, auth, id) {
  const row = await tx.document.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } } });
  if (!row) throw notFound('Document');
  return row;
}

const reviewRights = (auth, row) =>
  auth.permissions.has('students.manage') || Boolean(row.admissionId && auth.permissions.has('admissions.manage'));

export async function downloadDocument(auth, id) {
  const document = await withTenant(auth.schoolId, async (tx) => {
    const row = await findDocument(tx, auth, id);
    if (!reviewRights(auth, row)) {
      // Only the student or a linked parent. Teachers do not get documents.
      const family =
        row.studentId &&
        (await tx.student.findFirst({
          where: {
            id: row.studentId,
            schoolId: auth.schoolId,
            OR: [{ userId: auth.userId }, { parentStudentLinks: { some: { parent: { userId: auth.userId } } } }],
          },
        }));
      if (!family) throw notFound('Document');
    }
    await record(tx, auth, { action: 'document.downloaded', entityType: 'document', entityId: id });
    return row;
  });
  return { body: await storage.get(document.storageKey), mimeType: document.mimeType, fileName: document.fileName };
}

export const verifyDocument = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const row = await findDocument(tx, auth, id);
    if (!reviewRights(auth, row)) throw forbidden();
    await tx.document.update({ where: { id }, data: { verifiedAt: new Date() } });
    await record(tx, auth, { action: 'document.verified', entityType: 'document', entityId: id });
  });

export async function removeDocument(auth, id) {
  const key = await withTenant(auth.schoolId, async (tx) => {
    const row = await findDocument(tx, auth, id);
    if (!reviewRights(auth, row)) throw forbidden();
    await tx.document.delete({ where: { id } });
    await record(tx, auth, { action: 'document.deleted', entityType: 'document', entityId: id, metadata: { kind: row.kind } });
    return row.storageKey;
  });
  await storage.delete(key);
}
