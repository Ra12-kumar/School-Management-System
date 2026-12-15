import { withTenant } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { formatNumber, nextNumber } from '../../utils/sequence.js';
import { record } from '../audit/audit.service.js';
import { chargeOnEnrolment } from '../fees/fees.charges.js';
import { placeStudent } from '../students/students.enrollment.js';
import { ensureAccount } from '../users/accounts.js';
import { linkParent } from '../parents/parents.service.js';
import { notifyStudents } from '../notifications/notify.js';
import * as repo from './admissions.repository.js';

const NEXT = {
  INQUIRY: ['APPLICATION', 'REJECTED'],
  APPLICATION: ['VERIFICATION', 'REJECTED'],
  VERIFICATION: ['APPROVED', 'REJECTED'],
  APPROVED: ['REJECTED'],
  REJECTED: ['APPLICATION'],
  ENROLLED: [],
};

const detail = (tx, auth, id) =>
  repo.find(tx, auth.schoolId, id).then((a) => {
    if (!a) throw notFound('Admission');
    const { admissionEvents, documents, ...rest } = a;
    return { ...rest, events: admissionEvents, documents: documents.map(({ storageKey, ...d }) => d), allowedStatuses: NEXT[a.status] };
  });

export const list = (auth, query) => withTenant(auth.schoolId, (tx) => repo.list(tx, auth.schoolId, query));
export const all = (auth, query) => withTenant(auth.schoolId, (tx) => repo.all(tx, auth.schoolId, query));
export const get = (auth, id) => withTenant(auth.schoolId, (tx) => detail(tx, auth, id));

export const create = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (data.studentId) {
      const student = await tx.student.findUnique({ where: { schoolId_id: { schoolId, id: data.studentId } } });
      if (!student) throw notFound('Student');
      if (student.status === 'ACTIVE') throw conflict('This student is already enrolled');
    }
    const year = new Date().getFullYear();
    const applicationNo = formatNumber(`APP-${year}`, await nextNumber(tx, schoolId, `application-${year}`));
    const row = await tx.admission.create({ data: { ...data, schoolId, applicationNo, isReadmission: Boolean(data.studentId) } });
    await repo.addEvent(tx, auth, row.id, row.status);
    await record(tx, auth, { action: 'admission.created', entityType: 'admission', entityId: row.id, metadata: { applicationNo } });
    return detail(tx, auth, row.id);
  });

export const update = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const current = await detail(tx, auth, id);
    if (['APPROVED', 'ENROLLED'].includes(current.status)) throw conflict('Approved admissions cannot be edited');
    await tx.admission.update({ where: { id }, data });
    await record(tx, auth, { action: 'admission.updated', entityType: 'admission', entityId: id, metadata: { fields: Object.keys(data) } });
    return detail(tx, auth, id);
  });

export const transition = (auth, id, { status, note }) =>
  withTenant(auth.schoolId, async (tx) => {
    const current = await detail(tx, auth, id);
    if (!NEXT[current.status].includes(status)) throw conflict(`An application cannot move from ${current.status} to ${status}`);
    if (status === 'VERIFICATION' && current.documents.length === 0) throw badRequest('Upload the required documents first');
    if (status === 'APPROVED') {
      if (!auth.isAdmin) throw forbidden('Only an Admin can approve an admission');
      if (current.documents.some((d) => !d.verifiedAt)) throw badRequest('Verify every document before approval');
    }
    // Conditional on the old status, so two people cannot move it twice.
    const { count } = await tx.admission.updateMany({ where: { id, schoolId: auth.schoolId, status: current.status }, data: { status } });
    if (!count) throw conflict('This application changed while you were viewing it. Reload and try again.');
    await repo.addEvent(tx, auth, id, status, note);
    await record(tx, auth, { action: `admission.${status.toLowerCase()}`, entityType: 'admission', entityId: id });
    return detail(tx, auth, id);
  });

// Approval to student: ID generation, class assignment, documents and dashboard accounts in one transaction.
export async function enrolWithin(tx, auth, id, { sectionId, rollNo, admissionDate, studentEmail, createParentAccount }) {
  const { schoolId } = auth;
  const claim = await tx.admission.updateMany({ where: { id, schoolId, status: 'APPROVED' }, data: { status: 'ENROLLED', admissionDate } });
  if (!claim.count) {
    await detail(tx, auth, id);
    throw conflict('Only an approved application can be enrolled');
  }
  const a = await tx.admission.findUnique({ where: { id } });
  const section = await tx.section.findUnique({ where: { schoolId_id: { schoolId, id: sectionId } } });
  if (!section || section.classId !== a.classId) throw badRequest('Choose a section of the class applied for');

  let student;
  if (a.studentId) {
    student = await tx.student.update({ where: { id: a.studentId }, data: { status: 'ACTIVE' } });
  } else {
    const year = admissionDate.getUTCFullYear();
    student = await tx.student.create({
      data: {
        schoolId,
        admissionNo: formatNumber(`ADM-${year}`, await nextNumber(tx, schoolId, `admission-${year}`)),
        studentCode: formatNumber('STU', await nextNumber(tx, schoolId, 'student'), 6),
        fullName: a.studentName,
        dateOfBirth: a.dateOfBirth,
        gender: a.gender,
        address: a.address,
        previousSchool: a.previousSchool,
        previousClass: a.previousClass,
        admissionDate,
      },
    });
    const guardians = [
      a.fatherName && { relation: 'FATHER', fullName: a.fatherName },
      a.motherName && { relation: 'MOTHER', fullName: a.motherName },
    ].filter(Boolean);
    if (!guardians.length) guardians.push({ relation: 'GUARDIAN', fullName: `Guardian of ${a.studentName}` });
    await tx.studentGuardian.createMany({
      data: guardians.map((g, i) => ({
        ...g, schoolId, studentId: student.id,
        ...(i === 0 && { isPrimary: true, phone: a.parentPhone, email: a.parentEmail }),
      })),
    });
  }

  await placeStudent(tx, auth, { studentId: student.id, academicYearId: a.academicYearId, section, rollNo });
  await chargeOnEnrolment(tx, schoolId, {
    studentId: student.id, academicYearId: a.academicYearId, classId: section.classId, isNewAdmission: !a.studentId,
  });
  await tx.document.updateMany({ where: { schoolId, admissionId: id }, data: { studentId: student.id } });
  await tx.admission.update({ where: { id }, data: { studentId: student.id } });

  const activations = [];
  if (studentEmail && !student.userId) {
    const account = await ensureAccount(tx, auth, { email: studentEmail, fullName: student.fullName, roleKey: 'student' });
    await tx.student.update({ where: { id: student.id }, data: { userId: account.userId } });
    if (account.activation) activations.push({ for: 'student', ...account.activation });
  }
  if (createParentAccount) {
    if (!a.parentEmail) throw badRequest('Add a parent email to create a parent account');
    const parent = await linkParent(tx, auth, {
      email: a.parentEmail, fullName: a.fatherName || a.motherName || 'Parent', phone: a.parentPhone, studentIds: [student.id],
    });
    if (parent.activation) activations.push({ for: 'parent', ...parent.activation });
  }

  const schoolClass = await tx.schoolClass.findUnique({ where: { schoolId_id: { schoolId, id: section.classId } } });
  await notifyStudents(tx, schoolId, 'admission_confirmation', [student.id], { className: `${schoolClass.name} ${section.name}` }, { dedupe: id });
  await repo.addEvent(tx, auth, id, 'ENROLLED');
  await record(tx, auth, { action: 'admission.enrolled', entityType: 'admission', entityId: id, metadata: { studentCode: student.studentCode } });
  return { admission: await detail(tx, auth, id), studentId: student.id, activations };
}

export const enroll = (auth, id, data) => withTenant(auth.schoolId, (tx) => enrolWithin(tx, auth, id, data));
