// A school working day, for a student, is a day on which their register was taken.
// Percentage is present plus late, divided by those days.
import { withTenant } from '../../db/index.js';
import { addDays, isoDate, today } from '../../utils/dates.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { notifyStudents } from '../notifications/notify.js';
import { assignmentsOf, roll, sectionName, sectionsWithClass } from '../common/teaching.js';
import { visibleStudent } from '../students/students.access.js';

export const MARK = 'attendance.mark';
export const MANAGE = 'attendance.manage';
// Teachers may fill or correct a register this many days back. Older days need attendance.manage.
const TEACHER_WINDOW = 7;

async function allowedSectionIds(tx, auth) {
  if (auth.permissions.has(MANAGE)) return null;
  if (!auth.permissions.has(MARK)) throw forbidden();
  return [...new Set((await assignmentsOf(tx, auth)).map((a) => a.sectionId))];
}

async function requireSection(tx, auth, sectionId) {
  const allowed = await allowedSectionIds(tx, auth);
  if (allowed && !allowed.includes(sectionId)) throw notFound('Section');
  const [section] = await sectionsWithClass(tx, auth.schoolId, { id: sectionId });
  if (!section) throw notFound('Section');
  return section;
}

async function yearOf(tx, schoolId, date) {
  // Years can overlap by a few weeks. The current one wins, then the newest.
  const year = await tx.academicYear.findFirst({
    where: { schoolId, startDate: { lte: date }, endDate: { gte: date } },
    orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }],
  });
  if (!year) throw badRequest('That date is not inside any academic year');
  return year;
}

const editable = (auth, date) => date <= today() && (auth.permissions.has(MANAGE) || date >= addDays(today(), -TEACHER_WINDOW));

export const mySections = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const allowed = await allowedSectionIds(tx, auth);
    const rows = await sectionsWithClass(tx, auth.schoolId, allowed ? { id: { in: allowed } } : {});
    return { items: rows.map((s) => ({ id: s.id, name: sectionName(s) })) };
  });

export const register = (auth, { sectionId, date }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const section = await requireSection(tx, auth, sectionId);
    const year = await yearOf(tx, schoolId, date);
    const students = await roll(tx, schoolId, sectionId, year.id);
    const marks = await tx.studentAttendance.findMany({ where: { schoolId, date, studentId: { in: students.map((s) => s.id) } } });
    const byStudent = new Map(marks.map((m) => [m.studentId, m.status]));
    return {
      section: sectionName(section),
      date: isoDate(date),
      editable: editable(auth, date),
      submitted: marks.length > 0,
      students: students.map(({ admissionDate, ...s }) => ({ ...s, status: byStudent.get(s.id) ?? null })),
    };
  });

export const save = (auth, { sectionId, date, entries, reason }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await requireSection(tx, auth, sectionId);
    if (date > today()) throw badRequest('Attendance cannot be marked for a future date');
    if (!editable(auth, date)) throw forbidden(`Registers older than ${TEACHER_WINDOW} days can only be changed by the office`);
    const year = await yearOf(tx, schoolId, date);
    const onRoll = new Set((await roll(tx, schoolId, sectionId, year.id)).map((s) => s.id));
    if (entries.some((e) => !onRoll.has(e.studentId))) throw badRequest('A student in the list is not in this section');

    const existing = new Map(
      (await tx.studentAttendance.findMany({ where: { schoolId, date, studentId: { in: entries.map((e) => e.studentId) } } })).map((m) => [m.studentId, m]),
    );
    const changes = entries.filter((e) => existing.has(e.studentId) && existing.get(e.studentId).status !== e.status);
    if (changes.length && !reason) throw badRequest('Give a reason for changing a submitted register', { reason: 'Required for corrections' });

    const fresh = entries.filter((e) => !existing.has(e.studentId));
    await tx.studentAttendance.createMany({
      data: fresh.map((e) => ({ schoolId, date, sectionId, academicYearId: year.id, studentId: e.studentId, status: e.status, markedBy: auth.userId })),
    });
    for (const change of changes) {
      const row = existing.get(change.studentId);
      await tx.studentAttendance.update({ where: { id: row.id }, data: { status: change.status, markedBy: auth.userId } });
      await tx.attendanceCorrection.create({
        data: {
          schoolId, attendanceId: row.id, fromStatus: row.status, toStatus: change.status,
          reason, changedBy: auth.userId, changedByName: auth.fullName,
        },
      });
    }
    await record(tx, auth, {
      action: changes.length ? 'attendance.corrected' : 'attendance.marked', entityType: 'section', entityId: sectionId,
      metadata: { date: isoDate(date), marked: fresh.length, corrected: changes.length },
    });
    const newlyAbsent = [...fresh, ...changes].filter((e) => e.status === 'ABSENT').map((e) => e.studentId);
    await notifyStudents(tx, schoolId, 'absence', newlyAbsent, { date: isoDate(date) }, { dedupe: isoDate(date) });
    return { marked: fresh.length, corrected: changes.length, newlyAbsent };
  });

const tally = (rows) => {
  const count = (status) => rows.filter((r) => r.status === status).length;
  const present = count('PRESENT');
  const late = count('LATE');
  const absent = count('ABSENT');
  const days = rows.length;
  return { days, present, late, absent, percentage: days ? Math.round(((present + late) / days) * 1000) / 10 : null };
};

const period = ({ from, to }) => ({ ...((from || to) && { date: { ...(from && { gte: from }), ...(to && { lte: to }) } }) });

export const studentRecord = (auth, studentId, query) =>
  withTenant(auth.schoolId, async (tx) => {
    await visibleStudent(tx, auth, studentId, { select: { id: true } });
    const staff = auth.permissions.has(MANAGE) || auth.permissions.has(MARK);
    const rows = await tx.studentAttendance.findMany({
      where: { schoolId: auth.schoolId, studentId, ...period(query) },
      include: staff ? { corrections: { orderBy: { createdAt: 'asc' } } } : undefined,
      orderBy: { date: 'desc' },
    });
    return { summary: tally(rows), records: rows.map(({ markedBy, ...r }) => r) };
  });

export async function sectionReportRows(tx, schoolId, sectionId, query) {
  const marks = await tx.studentAttendance.findMany({
    where: { schoolId, sectionId, ...period(query) },
    include: { student: { select: { fullName: true, studentCode: true } } },
  });
  return [...Map.groupBy(marks, (m) => m.studentId)]
    .map(([studentId, rows]) => ({ studentId, studentName: rows[0].student.fullName, studentCode: rows[0].student.studentCode, ...tally(rows) }))
    .sort((a, b) => a.studentName.localeCompare(b.studentName));
}

export const sectionReport = (auth, { sectionId, ...query }) =>
  withTenant(auth.schoolId, async (tx) => {
    const section = await requireSection(tx, auth, sectionId);
    return { section: sectionName(section), items: await sectionReportRows(tx, auth.schoolId, sectionId, query) };
  });

// Every section for one day, or for each day of one month.
export const overview = (auth, { date, month }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (month) {
      const from = new Date(`${month}-01T00:00:00Z`);
      const to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
      const rows = await tx.studentAttendance.groupBy({ by: ['date', 'status'], where: { schoolId, date: { gte: from, lte: to } }, _count: true });
      const days = [...Map.groupBy(rows, (r) => isoDate(r.date))].sort().map(([day, list]) => {
        const of = (s) => list.find((r) => r.status === s)?._count ?? 0;
        return { day, present: of('PRESENT'), late: of('LATE'), absent: of('ABSENT') };
      });
      return { month, days };
    }
    const day = date ?? today();
    const sections = await sectionsWithClass(tx, schoolId);
    const marks = await tx.studentAttendance.groupBy({ by: ['sectionId', 'status'], where: { schoolId, date: day }, _count: true });
    const year = await yearOf(tx, schoolId, day);
    const strength = await tx.enrollment.groupBy({
      by: ['sectionId'],
      where: { schoolId, academicYearId: year.id, status: 'ENROLLED', student: { status: 'ACTIVE' } },
      _count: true,
    });
    return {
      date: isoDate(day),
      sections: sections.map((s) => {
        const of = (status) => marks.find((m) => m.sectionId === s.id && m.status === status)?._count ?? 0;
        const total = strength.find((r) => r.sectionId === s.id)?._count ?? 0;
        const [present, late, absent] = [of('PRESENT'), of('LATE'), of('ABSENT')];
        return { sectionId: s.id, name: sectionName(s), total, present, late, absent, unmarked: Math.max(0, total - present - late - absent) };
      }),
    };
  });

export const teacherRegister = (auth, { date }) =>
  withTenant(auth.schoolId, async (tx) => {
    const day = date ?? today();
    const teachers = await tx.teacher.findMany({
      where: { schoolId: auth.schoolId, status: { not: 'LEFT' } },
      select: { id: true, fullName: true, employeeId: true },
      orderBy: { fullName: 'asc' },
    });
    const marks = await tx.teacherAttendance.findMany({ where: { schoolId: auth.schoolId, date: day } });
    return { date: isoDate(day), teachers: teachers.map((t) => ({ ...t, status: marks.find((m) => m.teacherId === t.id)?.status ?? null })) };
  });

export const saveTeachers = (auth, { date, entries }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (date > today()) throw badRequest('Attendance cannot be marked for a future date');
    const known = await tx.teacher.count({ where: { schoolId, id: { in: entries.map((e) => e.teacherId) } } });
    if (known !== entries.length) throw badRequest('Unknown teacher in the list');
    for (const { teacherId, status } of entries) {
      await tx.teacherAttendance.upsert({
        where: { schoolId_teacherId_date: { schoolId, teacherId, date } },
        create: { schoolId, teacherId, date, status, markedBy: auth.userId },
        update: { status, markedBy: auth.userId },
      });
    }
    await record(tx, auth, { action: 'attendance.teachers_marked', entityType: 'school', entityId: schoolId, metadata: { date: isoDate(date), count: entries.length } });
    return { marked: entries.length };
  });

export const teacherReport = (auth, query) =>
  withTenant(auth.schoolId, async (tx) => {
    const marks = await tx.teacherAttendance.findMany({
      where: { schoolId: auth.schoolId, ...period(query) },
      include: { teacher: { select: { fullName: true, employeeId: true } } },
    });
    return {
      items: [...Map.groupBy(marks, (m) => m.teacherId)]
        .map(([teacherId, rows]) => ({ teacherId, name: rows[0].teacher.fullName, employeeId: rows[0].teacher.employeeId, ...tally(rows) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
