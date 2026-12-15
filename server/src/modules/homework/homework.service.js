import { withTenant } from '../../db/index.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { assignmentsOf, sectionName } from '../common/teaching.js';
import { reportCardsOf } from '../exams/exams.service.js';
import { visibleStudent } from '../students/students.access.js';

const include = { section: { include: { schoolClass: true } }, subject: { select: { name: true } } };
const present = ({ section, subject, ...h }) => ({ ...h, sectionName: sectionName(section), subjectName: subject.name });

const currentSection = async (tx, schoolId, studentId) =>
  (await tx.enrollment.findFirst({ where: { schoolId, studentId, academicYear: { isCurrent: true }, status: 'ENROLLED' } }))?.sectionId;

// The office sees all sections, teachers their own, families the sections their children are in.
async function visibleSections(tx, auth) {
  const { schoolId, userId, permissions } = auth;
  if (permissions.has('academics.manage')) return null;
  const sections = new Set();
  if (permissions.has('homework.manage')) for (const a of await assignmentsOf(tx, auth)) sections.add(a.sectionId);
  const family = [
    ...(permissions.has('self.read') ? [{ userId }] : []),
    ...(permissions.has('children.read') ? [{ parentStudentLinks: { some: { parent: { userId } } } }] : []),
  ];
  if (family.length) {
    const students = await tx.student.findMany({ where: { schoolId, OR: family }, select: { id: true } });
    for (const s of students) sections.add(await currentSection(tx, schoolId, s.id));
  }
  sections.delete(undefined);
  return [...sections];
}

export const list = (auth, { sectionId, studentId }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    let wanted = sectionId;
    if (studentId) {
      await visibleStudent(tx, auth, studentId, { select: { id: true } });
      wanted = await currentSection(tx, schoolId, studentId);
      if (!wanted) return { items: [] };
    }
    const allowed = await visibleSections(tx, auth);
    if (wanted && allowed && !allowed.includes(wanted)) throw notFound('Section');
    const rows = await tx.homework.findMany({
      where: { schoolId, ...(wanted ? { sectionId: wanted } : allowed && { sectionId: { in: allowed } }) },
      include,
      orderBy: { dueDate: 'desc' },
      take: 200,
    });
    return { items: rows.map(present) };
  });

async function requireTeaching(tx, auth, sectionId, subjectId) {
  if (auth.permissions.has('academics.manage')) return;
  const mine = await assignmentsOf(tx, auth);
  if (!mine.some((a) => a.sectionId === sectionId && (a.subjectId === subjectId || a.isClassTeacher))) {
    throw forbidden('You are not assigned to this subject and section');
  }
}

export const create = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const section = await tx.section.findUnique({ where: { schoolId_id: { schoolId, id: data.sectionId } } });
    if (!section) throw badRequest('Unknown section');
    const taught = await tx.classSubject.findFirst({ where: { schoolId, classId: section.classId, subjectId: data.subjectId } });
    if (!taught) throw badRequest('This class does not take that subject');
    await requireTeaching(tx, auth, data.sectionId, data.subjectId);
    const made = await tx.homework.create({ data: { ...data, schoolId, createdBy: auth.userId }, include });
    await record(tx, auth, { action: 'homework.created', entityType: 'homework', entityId: made.id });
    return present(made);
  });

export const remove = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const row = await tx.homework.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } } });
    if (!row) throw notFound('Homework');
    await requireTeaching(tx, auth, row.sectionId, row.subjectId);
    await tx.homework.delete({ where: { id } });
    await record(tx, auth, { action: 'homework.deleted', entityType: 'homework', entityId: id });
  });

export const performance = (auth, studentId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await visibleStudent(tx, auth, studentId, { select: { id: true } });
    const marks = await tx.studentAttendance.groupBy({ by: ['status'], where: { schoolId, studentId }, _count: true });
    const days = marks.reduce((n, m) => n + m._count, 0);
    const attended = marks.filter((m) => m.status !== 'ABSENT').reduce((n, m) => n + m._count, 0);
    return {
      attendance: { days, attended, percentage: days ? Math.round((attended / days) * 1000) / 10 : null },
      exams: (await reportCardsOf(tx, schoolId, studentId)).map((c) => ({
        id: c.id, exam: c.exam.name, year: c.exam.academicYear.name, percentage: c.percentage, grade: c.grade, passed: c.passed, lines: c.lines,
      })),
      remarks: await tx.studentRemark.findMany({ where: { schoolId, studentId }, orderBy: { createdAt: 'desc' } }),
    };
  });

export const addRemark = (auth, studentId, { text }) =>
  withTenant(auth.schoolId, async (tx) => {
    // For a teacher this limits remarks to students of their sections.
    await visibleStudent(tx, auth, studentId, { select: { id: true } });
    const made = await tx.studentRemark.create({
      data: { schoolId: auth.schoolId, studentId, text, authorId: auth.userId, authorName: auth.fullName },
    });
    await record(tx, auth, { action: 'student.remark_added', entityType: 'student', entityId: studentId });
    return made;
  });
