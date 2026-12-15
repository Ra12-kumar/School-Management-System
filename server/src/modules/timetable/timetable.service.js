// A section has one published timetable and at most one draft. Publishing archives the previous
// one, so history is kept. Nobody and no room can be in two places in the same period.
import { withTenant } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { sectionName } from '../common/teaching.js';

export const MANAGE = 'timetable.manage';
export const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });
const entryInclude = {
  period: true,
  subject: { select: { name: true, code: true } },
  teacher: { select: { fullName: true } },
  classroom: { select: { name: true } },
};
const include = {
  section: { include: { schoolClass: { select: { name: true } } } },
  academicYear: { select: { name: true } },
  entries: { include: entryInclude },
};

const present = ({ section, academicYear, entries, ...t }) => ({
  ...t,
  sectionName: sectionName(section),
  classId: section.classId,
  yearName: academicYear.name,
  entries: entries
    .map(({ period, subject, teacher, classroom, ...e }) => ({
      ...e,
      periodName: period.name,
      startTime: period.startTime,
      endTime: period.endTime,
      subjectName: subject.name,
      teacherName: teacher?.fullName ?? null,
      roomName: classroom?.name ?? null,
    }))
    .sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime)),
});

// Bell periods may not overlap, so "same day and same period" is the whole conflict rule.
export async function preparePeriod(tx, auth, data, before) {
  const start = data.startTime ?? before?.startTime;
  const end = data.endTime ?? before?.endTime;
  if (end <= start) throw badRequest('The end time must be after the start time');
  const clash = await tx.period.findFirst({
    where: { schoolId: auth.schoolId, startTime: { lt: end }, endTime: { gt: start }, ...(before && { id: { not: before.id } }) },
  });
  if (clash) throw conflict(`These times overlap "${clash.name}" (${clash.startTime} to ${clash.endTime})`);
  return data;
}

async function find(tx, schoolId, id) {
  const row = await tx.timetable.findUnique({ ...key(schoolId, id), include });
  if (!row) throw notFound('Timetable');
  return row;
}

function requireDraft(timetable) {
  if (timetable.status !== 'DRAFT') throw conflict('Only a draft can be edited. Start a new draft to change a published timetable.');
}

// Serialises timetable changes within one school, so two editors cannot both take the last free slot.
const lockSchool = (tx, schoolId) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`timetable:${schoolId}`}))`;

async function clashes(tx, schoolId, timetable, entries) {
  const found = [];
  for (const e of entries) {
    const or = [e.teacherId && { teacherId: e.teacherId }, e.classroomId && { classroomId: e.classroomId }].filter(Boolean);
    if (!or.length) continue;
    const other = await tx.timetableEntry.findFirst({
      where: {
        schoolId, day: e.day, periodId: e.periodId, OR: or,
        timetable: { status: 'PUBLISHED', academicYearId: timetable.academicYearId, sectionId: { not: timetable.sectionId } },
      },
      include: { ...entryInclude, timetable: { include: { section: { include: { schoolClass: true } } } } },
    });
    if (other) {
      const who = e.teacherId && other.teacherId === e.teacherId ? other.teacher.fullName : `Room ${other.classroom.name}`;
      found.push(`${who} is already with ${sectionName(other.timetable.section)} on ${DAYS[e.day]}, ${other.period.name}`);
    }
  }
  return found;
}

export const list = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: (await tx.timetable.findMany({ where: { schoolId: auth.schoolId, ...filters }, include, orderBy: { version: 'desc' } })).map(present),
  }));

export const get = (auth, id) => withTenant(auth.schoolId, async (tx) => present(await find(tx, auth.schoolId, id)));

export const createDraft = (auth, { sectionId, academicYearId, workingDays }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await lockSchool(tx, schoolId);
    if (!(await tx.section.findUnique(key(schoolId, sectionId)))) throw badRequest('Unknown section');
    if (!(await tx.academicYear.findUnique(key(schoolId, academicYearId)))) throw badRequest('Unknown academic year');
    const versions = await tx.timetable.findMany({
      where: { schoolId, sectionId, academicYearId }, include: { entries: true }, orderBy: { version: 'desc' },
    });
    if (versions.some((t) => t.status === 'DRAFT')) throw conflict('There is already a draft for this section');
    const live = versions.find((t) => t.status === 'PUBLISHED');
    const made = await tx.timetable.create({
      data: {
        schoolId, sectionId, academicYearId,
        version: (versions[0]?.version ?? 0) + 1,
        workingDays: workingDays ?? live?.workingDays,
      },
    });
    if (live) {
      await tx.timetableEntry.createMany({
        data: live.entries.map(({ id, timetableId, ...e }) => ({ ...e, timetableId: made.id })),
      });
    }
    await record(tx, auth, { action: 'timetable.draft_created', entityType: 'timetable', entityId: made.id, metadata: { version: made.version } });
    return present(await find(tx, schoolId, made.id));
  });

export const putEntry = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await lockSchool(tx, schoolId);
    const timetable = await find(tx, schoolId, id);
    requireDraft(timetable);
    if (!timetable.workingDays.includes(data.day)) throw badRequest(`${DAYS[data.day]} is not a working day in this timetable`);
    const period = await tx.period.findUnique(key(schoolId, data.periodId));
    if (!period) throw badRequest('Unknown period');
    if (period.isBreak) throw badRequest('Lessons cannot be placed in a break');
    const taught = await tx.classSubject.findFirst({ where: { schoolId, classId: timetable.section.classId, subjectId: data.subjectId } });
    if (!taught) throw badRequest('This class does not take that subject');
    if (data.teacherId && !(await tx.teacher.findUnique(key(schoolId, data.teacherId)))) throw badRequest('Unknown teacher');
    if (data.classroomId && !(await tx.classroom.findUnique(key(schoolId, data.classroomId)))) throw badRequest('Unknown classroom');
    const [problem] = await clashes(tx, schoolId, timetable, [data]);
    if (problem) throw conflict(problem);
    await tx.timetableEntry.upsert({
      where: { schoolId_timetableId_day_periodId: { schoolId, timetableId: id, day: data.day, periodId: data.periodId } },
      create: { ...data, schoolId, timetableId: id },
      update: { subjectId: data.subjectId, teacherId: data.teacherId ?? null, classroomId: data.classroomId ?? null },
    });
    return present(await find(tx, schoolId, id));
  });

export const removeEntry = (auth, id, entryId) =>
  withTenant(auth.schoolId, async (tx) => {
    requireDraft(await find(tx, auth.schoolId, id));
    const { count } = await tx.timetableEntry.deleteMany({ where: { id: entryId, timetableId: id, schoolId: auth.schoolId } });
    if (!count) throw notFound('Lesson');
  });

export const publish = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await lockSchool(tx, schoolId);
    const timetable = await find(tx, schoolId, id);
    requireDraft(timetable);
    if (!timetable.entries.length) throw badRequest('Add lessons before publishing');
    // Checked again: other sections may have been published since these lessons were added.
    const problems = await clashes(tx, schoolId, timetable, timetable.entries);
    if (problems.length) throw conflict(problems.join('. '));
    await tx.timetable.updateMany({
      where: { schoolId, sectionId: timetable.sectionId, academicYearId: timetable.academicYearId, status: 'PUBLISHED' },
      data: { status: 'ARCHIVED' },
    });
    await tx.timetable.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    await record(tx, auth, { action: 'timetable.published', entityType: 'timetable', entityId: id, metadata: { version: timetable.version } });
    return present(await find(tx, schoolId, id));
  });

export const removeDraft = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    requireDraft(await find(tx, auth.schoolId, id));
    await tx.timetable.delete({ where: { id } });
    await record(tx, auth, { action: 'timetable.draft_deleted', entityType: 'timetable', entityId: id });
  });

// Teachers get their own week; students and parents get the section's week.
export const mine = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId, userId, permissions } = auth;
    if (!['timetable.read_own', 'self.read', 'children.read'].some((p) => permissions.has(p))) throw forbidden();
    const live = { status: 'PUBLISHED', academicYear: { isCurrent: true } };
    const result = [];

    const teaching = await tx.timetableEntry.findMany({
      where: { schoolId, teacher: { userId }, timetable: live },
      include: { ...entryInclude, timetable: { include: { section: { include: { schoolClass: true } } } } },
    });
    if (teaching.length) {
      result.push({
        title: 'My teaching week',
        entries: teaching
          .map(({ timetable, period, subject, classroom, teacher, ...e }) => ({
            ...e, periodName: period.name, startTime: period.startTime, endTime: period.endTime,
            subjectName: subject.name, sectionName: sectionName(timetable.section), roomName: classroom?.name ?? null,
          }))
          .sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime)),
      });
    }

    const students = await tx.student.findMany({
      where: {
        schoolId,
        OR: [
          ...(permissions.has('self.read') ? [{ userId }] : []),
          ...(permissions.has('children.read') ? [{ parentStudentLinks: { some: { parent: { userId } } } }] : []),
          { id: { in: [] } },
        ],
      },
      include: { enrollments: { where: { academicYear: { isCurrent: true }, status: 'ENROLLED' } } },
    });
    for (const student of students) {
      const sectionId = student.enrollments[0]?.sectionId;
      if (!sectionId) continue;
      const timetable = await tx.timetable.findFirst({ where: { schoolId, sectionId, ...live }, include });
      if (timetable) result.push({ title: `${student.fullName}, ${sectionName(timetable.section)}`, entries: present(timetable).entries });
    }
    return { items: result };
  });
