// Direct admission by a class teacher into their own class. Creates the same records as the
// admissions workflow, so an Admin sees and manages them in the usual places.
import { withTenant } from '../../db/index.js';
import { issuePasswordLink } from '../auth/auth.passwordLinks.js';
import { newStorageKey, storage } from '../../storage/index.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { formatNumber, nextNumber } from '../../utils/sequence.js';
import * as repo from '../admissions/admissions.repository.js';
import { enrolWithin } from '../admissions/admissions.service.js';
import { record } from '../audit/audit.service.js';
import { requireStudentAccess, visibleStudent } from '../students/students.access.js';
import { aadhaarDigest, maskAadhaar, protectAadhaar } from './aadhaar.js';

// The sections this signed in person is the class teacher of, this year. It takes the Class Teacher
// role to enrol at all, and an assignment to say for which section.
async function classesOf(tx, auth) {
  if (!['teacher', 'class_teacher'].every((role) => auth.roles.includes(role))) return [];
  const rows = await tx.teacherAssignment.findMany({
    where: { schoolId: auth.schoolId, isClassTeacher: true, teacher: { userId: auth.userId, status: { not: 'LEFT' } }, academicYear: { isCurrent: true } },
    include: { section: { include: { schoolClass: { select: { name: true } } } }, academicYear: { select: { name: true } } },
  });
  return rows.map((a) => ({
    id: a.sectionId,
    name: `${a.section.schoolClass.name} ${a.section.name}`,
    classId: a.section.classId,
    academicYearId: a.academicYearId,
    yearName: a.academicYear.name,
  }));
}

export const myClasses = (auth) => withTenant(auth.schoolId, async (tx) => ({ items: await classesOf(tx, auth) }));

const DUPLICATE = 'A student with these details is already registered. Ask your Admin to check.';
const digits = (value) => String(value ?? '').replace(/\D/g, '').slice(-10);
const same = (a, b) => Boolean(a) && Boolean(b) && a.trim().toLowerCase() === b.trim().toLowerCase();

async function refuseDuplicate(tx, schoolId, data) {
  if (data.aadhaar) {
    const taken = await tx.studentIdentity.count({ where: { schoolId, aadhaarHash: aadhaarDigest(schoolId, data.aadhaar) } });
    if (taken) throw conflict(DUPLICATE);
  }
  // Same name and date of birth, with the same parent mobile or father.
  const namesakes = await tx.student.findMany({
    where: { schoolId, fullName: { equals: data.fullName, mode: 'insensitive' }, dateOfBirth: data.dateOfBirth },
    select: { studentGuardians: { select: { relation: true, fullName: true, phone: true } } },
  });
  const match = namesakes.some((s) =>
    s.studentGuardians.some((g) => digits(g.phone) === digits(data.parentPhone) || (g.relation === 'FATHER' && same(g.fullName, data.fatherName))),
  );
  if (match) throw conflict(DUPLICATE);
}

// A new account holding only the Student role. An email already in use gets no account and is never
// linked, so that enrolling cannot change what another person's account can do.
async function createLogin(tx, auth, studentId, { email, fullName }) {
  const { schoolId } = auth;
  const role = await tx.role.findUnique({ where: { schoolId_key: { schoolId, key: 'student' } } });
  const user = await tx.user.create({ data: { schoolId, email, fullName } });
  await tx.userRole.create({ data: { schoolId, userId: user.id, roleId: role.id } });
  await tx.student.update({ where: { id: studentId }, data: { userId: user.id } });
  await record(tx, auth, { action: 'student.account_created', entityType: 'student', entityId: studentId });
  return issuePasswordLink(tx, schoolId, user.id, 72);
}

export const enrol = (auth, data) =>
  withTenant(
    auth.schoolId,
    async (tx) => {
      const { schoolId } = auth;
      // Another teacher's class and a section that does not exist are answered alike.
      const own = (await classesOf(tx, auth)).find((c) => c.id === data.sectionId);
      if (!own) throw forbidden('You can enrol students only in your own class');

      // One enrolment at a time per school, so a repeated submission meets the duplicate check.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${schoolId}:enrol`}, 0))`;
      await refuseDuplicate(tx, schoolId, data);

      const year = new Date().getFullYear();
      const applicationNo = formatNumber(`APP-${year}`, await nextNumber(tx, schoolId, `application-${year}`));
      const admission = await tx.admission.create({
        data: {
          schoolId, applicationNo, status: 'APPROVED',
          studentName: data.fullName, dateOfBirth: data.dateOfBirth, gender: data.gender,
          fatherName: data.fatherName, motherName: data.motherName,
          parentPhone: data.parentPhone, parentEmail: data.parentEmail,
          address: data.address, previousSchool: data.previousSchool, previousClass: data.previousClass,
          classId: own.classId, academicYearId: own.academicYearId,
        },
      });
      await repo.addEvent(tx, auth, admission.id, 'APPLICATION', `Entered by the class teacher of ${own.name}`);
      const { studentId } = await enrolWithin(tx, auth, admission.id, {
        sectionId: own.id, admissionDate: data.admissionDate, createParentAccount: false,
      });

      await tx.studentIdentity.create({
        data: {
          schoolId, studentId, mobile: data.mobile, email: data.email,
          ...(data.aadhaar && protectAadhaar(schoolId, data.aadhaar)),
          ...(data.aadhaar && data.aadhaarConsent && { consentAt: new Date(), consentBy: auth.userId }),
        },
      });
      const taken = Boolean(data.email) && Boolean(await tx.user.count({ where: { schoolId, email: data.email } }));
      const activation = data.email && !taken ? await createLogin(tx, auth, studentId, data) : null;
      await record(tx, auth, {
        action: 'student.enrolled_by_class_teacher', entityType: 'student', entityId: studentId,
        metadata: { sectionId: own.id, aadhaarRecorded: Boolean(data.aadhaar) },
      });

      const student = await tx.student.findUnique({ where: { id: studentId }, select: { id: true, fullName: true, studentCode: true, admissionNo: true } });
      const loginNote = taken ? 'No sign in was created, because another account already uses this email.' : null;
      return { ...student, className: own.name, activation, loginNote };
    },
    { timeout: 45_000 },
  );

// Who may see a student's private details: Admin and record managers, the family, the class teacher.
async function accessTo(tx, auth, id) {
  requireStudentAccess(auth);
  const student = await visibleStudent(tx, auth, id, {
    include: { parentStudentLinks: { select: { parent: { select: { userId: true } } } }, enrollments: { where: { status: 'ENROLLED', academicYear: { isCurrent: true } } } },
  });
  const [placed] = student.enrollments;
  const teaches = Boolean(placed) && (await classesOf(tx, auth)).some((c) => c.id === placed.sectionId);
  const manage = auth.permissions.has('students.manage');
  const family = student.userId === auth.userId || student.parentStudentLinks.some((l) => l.parent.userId === auth.userId);
  return { placed, allowed: manage || family || teaches, canAddPhoto: manage || teaches };
}

const photoOf = (tx, schoolId, studentId) =>
  tx.document.findFirst({ where: { schoolId, studentId, kind: 'Photograph', mimeType: { startsWith: 'image/' } }, orderBy: { createdAt: 'desc' } });

export const details = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const { placed, allowed, canAddPhoto } = await accessTo(tx, auth, id);
    if (!allowed) return { allowed };
    const identity = await tx.studentIdentity.findUnique({ where: { schoolId_studentId: { schoolId, studentId: id } } });
    const assignment =
      placed &&
      (await tx.teacherAssignment.findFirst({
        where: { schoolId, sectionId: placed.sectionId, academicYearId: placed.academicYearId, isClassTeacher: true },
        include: { teacher: { select: { fullName: true } } },
      }));
    return {
      allowed,
      canAddPhoto,
      hasPhoto: Boolean(await photoOf(tx, schoolId, id)),
      classTeacher: assignment?.teacher.fullName ?? null,
      mobile: identity?.mobile ?? null,
      email: identity?.email ?? null,
      aadhaar: maskAadhaar(identity?.aadhaarLast4),
    };
  });

export async function photo(auth, id) {
  const document = await withTenant(auth.schoolId, async (tx) => {
    const { allowed } = await accessTo(tx, auth, id);
    const found = allowed && (await photoOf(tx, auth.schoolId, id));
    if (!found) throw notFound('Photograph');
    return found;
  });
  return { body: await storage.get(document.storageKey), mimeType: document.mimeType, fileName: document.fileName };
}

export async function addPhoto(auth, id, file) {
  const check = async (tx) => {
    if (!(await accessTo(tx, auth, id)).canAddPhoto) throw forbidden('You can add photographs only for your own class');
  };
  await withTenant(auth.schoolId, check);
  const storageKey = newStorageKey(auth.schoolId, 'documents', file.extension);
  await storage.put(storageKey, file.body, file.mimeType);
  try {
    await withTenant(auth.schoolId, async (tx) => {
      await check(tx);
      const row = await tx.document.create({
        data: { schoolId: auth.schoolId, studentId: id, kind: 'Photograph', fileName: file.fileName, mimeType: file.mimeType, size: file.size, storageKey, uploadedBy: auth.userId },
      });
      await record(tx, auth, { action: 'document.uploaded', entityType: 'document', entityId: row.id, metadata: { kind: row.kind } });
    });
  } catch (err) {
    await storage.delete(storageKey);
    throw err;
  }
}
