// Events, holidays and deadlines form the academic calendar, together with examination papers
// and fee due dates, which are read from their own records and never copied.
import { withTenant } from '../../db/index.js';
import { storage, newStorageKey } from '../../storage/index.js';
import { addDays, isoDate, today } from '../../utils/dates.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { assignmentsOf, sectionsWithClass } from '../common/teaching.js';
import { notifyStudents, notifyUsers } from '../notifications/notify.js';

export const MANAGE = 'events.manage';
export const TYPES = ['ANNUAL_FUNCTION', 'SPORTS', 'PTM', 'TRIP', 'HOLIDAY', 'EXAM', 'ADMISSION', 'FEE_DEADLINE', 'CULTURAL', 'OTHER'];
export const AUDIENCES = ['ALL', 'STAFF', 'PARENTS', 'STUDENTS', 'SECTION'];

const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });

// The sections and audiences that apply to the signed in person.
export async function reach(tx, auth) {
  const { schoolId, userId, roles } = auth;
  const audiences = ['ALL'];
  if (roles.includes('teacher') || roles.includes('staff')) audiences.push('STAFF');
  if (roles.includes('parent')) audiences.push('PARENTS');
  if (roles.includes('student')) audiences.push('STUDENTS');
  const mine = await tx.enrollment.findMany({
    where: { schoolId, academicYear: { isCurrent: true }, status: 'ENROLLED', student: { OR: [{ userId }, { parentStudentLinks: { some: { parent: { userId } } } }] } },
    select: { sectionId: true, studentId: true },
  });
  const sections = new Set(mine.map((e) => e.sectionId));
  if (roles.includes('teacher')) for (const a of await assignmentsOf(tx, auth)) sections.add(a.sectionId);
  return { audiences, sectionIds: [...sections], studentIds: mine.map((e) => e.studentId) };
}

// Managers see everything including drafts. Others see published items addressed to them.
export async function visibleWhere(tx, auth) {
  if (auth.permissions.has(MANAGE)) return {};
  const { audiences, sectionIds } = await reach(tx, auth);
  return { published: true, OR: [{ audience: { in: audiences } }, { audience: 'SECTION', sectionId: { in: sectionIds } }] };
}

// The gallery is not divided by section.
async function visibleMedia(tx, auth) {
  if (auth.permissions.has(MANAGE)) return {};
  return { published: true, audience: { in: (await reach(tx, auth)).audiences } };
}

async function checkAudience(tx, schoolId, { audience, sectionId }) {
  if (audience !== 'SECTION') return { audience, sectionId: null };
  if (!sectionId || !(await sectionsWithClass(tx, schoolId, { id: sectionId })).length) throw badRequest('Choose a section', { sectionId: 'Required' });
  return { audience, sectionId };
}

function checkDates(startsOn, endsOn) {
  if (endsOn < startsOn) throw badRequest('The end date is before the start date', { endsOn: 'Before the start date' });
}

export const list = (auth, { from, to, type }) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: await tx.schoolEvent.findMany({
      where: {
        schoolId: auth.schoolId,
        ...(type && { type }),
        ...(from && { endsOn: { gte: from } }),
        ...(to && { startsOn: { lte: to } }),
        AND: [await visibleWhere(tx, auth)],
      },
      include: { _count: { select: { media: true } } },
      orderBy: [{ startsOn: 'asc' }, { title: 'asc' }],
      take: 500,
    }),
  }));

// A month or year view: events, then examination papers and fee due dates the reader may know of.
export const calendar = (auth, { from, to }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId, permissions } = auth;
    const manager = permissions.has(MANAGE);
    const events = await tx.schoolEvent.findMany({
      where: { schoolId, endsOn: { gte: from }, startsOn: { lte: to }, AND: [await visibleWhere(tx, auth)] },
      select: { id: true, type: true, title: true, startsOn: true, endsOn: true, startTime: true, published: true },
    });
    const { studentIds } = await reach(tx, auth);
    const enrolments = await tx.enrollment.findMany({ where: { schoolId, studentId: { in: studentIds }, status: 'ENROLLED' }, select: { classId: true } });
    const teaching = auth.roles.includes('teacher') ? await assignmentsOf(tx, auth) : [];
    const officeExams = permissions.has('exams.manage');
    const classIds = [...new Set([...enrolments.map((e) => e.classId), ...teaching.map((a) => a.section?.classId).filter(Boolean)])];
    const papers = officeExams || classIds.length
      ? await tx.examinationSubject.findMany({
          where: { schoolId, date: { gte: from, lte: to }, ...(!officeExams && { classId: { in: classIds } }) },
          include: { exam: { select: { name: true } }, subject: { select: { name: true } }, schoolClass: { select: { name: true } } },
          take: 500,
        })
      : [];
    const officeFees = permissions.has('fees.collect') || permissions.has('fees.reports');
    const dues = officeFees || studentIds.length
      ? await tx.feeObligation.groupBy({
          by: ['dueDate'],
          where: { schoolId, status: 'OPEN', dueDate: { gte: from, lte: to }, ...(!officeFees && { studentId: { in: studentIds } }) },
        })
      : [];
    const entry = (e) => ({ ...e, startsOn: isoDate(e.startsOn), endsOn: isoDate(e.endsOn) });
    return {
      items: [
        ...events.map((e) => entry({ ...e, source: 'event', published: manager ? e.published : true })),
        ...papers.map((p) => entry({ id: p.id, source: 'exam', type: 'EXAM', title: `${p.exam.name}: ${p.subject.name}, ${p.schoolClass.name}`, startsOn: p.date, endsOn: p.date, startTime: p.startTime })),
        ...dues.map((d) => entry({ id: `fee-${isoDate(d.dueDate)}`, source: 'fee', type: 'FEE_DEADLINE', title: 'Fee due date', startsOn: d.dueDate, endsOn: d.dueDate })),
      ].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.title.localeCompare(b.title)),
    };
  });

export const create = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const endsOn = data.endsOn ?? data.startsOn;
    checkDates(data.startsOn, endsOn);
    const made = await tx.schoolEvent.create({ data: { ...data, ...(await checkAudience(tx, schoolId, data)), endsOn, schoolId, createdBy: auth.userId } });
    await record(tx, auth, { action: 'event.created', entityType: 'event', entityId: made.id, metadata: { title: made.title, published: made.published } });
    return made;
  });

export const update = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const found = await tx.schoolEvent.findUnique(key(schoolId, id));
    if (!found) throw notFound('Event');
    const next = { ...found, ...data, endsOn: data.endsOn ?? (data.startsOn && data.startsOn > found.endsOn ? data.startsOn : found.endsOn) };
    checkDates(next.startsOn, next.endsOn);
    const saved = await tx.schoolEvent.update({
      where: { id },
      data: {
        ...data,
        ...(await checkAudience(tx, schoolId, next)),
        endsOn: next.endsOn,
        // Moving an event means people should be reminded again.
        ...(data.startsOn && data.startsOn.getTime() !== found.startsOn.getTime() && { remindedAt: null }),
      },
    });
    await record(tx, auth, { action: 'event.updated', entityType: 'event', entityId: id, metadata: { title: saved.title, published: saved.published } });
    return saved;
  });

export const remove = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const found = await tx.schoolEvent.findUnique(key(auth.schoolId, id));
    if (!found) throw notFound('Event');
    // Photographs outlive the event they were filed under.
    await tx.galleryItem.updateMany({ where: { schoolId: auth.schoolId, eventId: id }, data: { eventId: null } });
    await tx.schoolEvent.delete({ where: { id } });
    await record(tx, auth, { action: 'event.deleted', entityType: 'event', entityId: id, metadata: { title: found.title } });
  });

async function sendReminder(tx, schoolId, event) {
  const variables = { eventTitle: event.title, date: isoDate(event.startsOn) };
  const options = { dedupe: `${event.id}:${isoDate(event.startsOn)}` };
  if (event.audience === 'SECTION') {
    const rows = await tx.enrollment.findMany({ where: { schoolId, sectionId: event.sectionId, academicYear: { isCurrent: true }, status: 'ENROLLED' }, select: { studentId: true } });
    return notifyStudents(tx, schoolId, 'event_reminder', rows.map((r) => r.studentId), variables, options);
  }
  const roles = { STAFF: ['teacher', 'staff'], PARENTS: ['parent'], STUDENTS: ['student'] }[event.audience];
  const users = await tx.user.findMany({
    where: { schoolId, status: { not: 'DISABLED' }, ...(roles && { userRoles: { some: { role: { key: { in: roles } } } } }) },
    select: { id: true },
  });
  return notifyUsers(tx, schoolId, 'event_reminder', users.map((u) => u.id), variables, options);
}

export const remind = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const event = await tx.schoolEvent.findUnique(key(schoolId, id));
    if (!event) throw notFound('Event');
    if (!event.published) throw badRequest('Publish the event before sending reminders');
    const queued = await sendReminder(tx, schoolId, event);
    await tx.schoolEvent.update({ where: { id }, data: { remindedAt: new Date() } });
    await record(tx, auth, { action: 'event.reminder_sent', entityType: 'event', entityId: id, metadata: { queued } });
    return { queued };
  });

// For the scheduler: events that have reached their reminder day and were not reminded.
export async function queueEventReminders(tx, schoolId) {
  const now = today();
  const due = await tx.schoolEvent.findMany({ where: { schoolId, published: true, remindedAt: null, remindDays: { not: null }, startsOn: { gte: now } } });
  let queued = 0;
  for (const event of due.filter((e) => addDays(e.startsOn, -e.remindDays) <= now)) {
    queued += await sendReminder(tx, schoolId, event);
    await tx.schoolEvent.update({ where: { id: event.id }, data: { remindedAt: new Date() } });
  }
  return queued;
}

/* Gallery */

const publicItem = ({ storageKey, uploadedBy, ...item }) => item;

export const gallery = (auth, { kind, eventId, locationId, page, pageSize }) =>
  withTenant(auth.schoolId, async (tx) => {
    const where = {
      schoolId: auth.schoolId, ...(kind && { kind }), ...(eventId && { eventId }), ...(locationId && { locationId }),
      AND: [await visibleMedia(tx, auth)],
    };
    return {
      items: (await tx.galleryItem.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })).map(publicItem),
      total: await tx.galleryItem.count({ where }),
      page,
      pageSize,
    };
  });

export async function addMedia(auth, data, file) {
  const video = file.mimeType.startsWith('video/');
  if (video !== (data.kind === 'VIDEO')) throw badRequest(video ? 'Choose the video kind for this file' : 'A video needs an MP4 file');
  const storageKey = newStorageKey(auth.schoolId, 'gallery', file.extension);
  await storage.put(storageKey, file.body, file.mimeType);
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      const { schoolId } = auth;
      if (data.eventId && !(await tx.schoolEvent.findUnique(key(schoolId, data.eventId)))) throw badRequest('Unknown event');
      if (data.locationId && !(await tx.schoolLocation.findUnique(key(schoolId, data.locationId)))) throw badRequest('Unknown campus');
      if (data.kind === 'CAMPUS' && !data.locationId) throw badRequest('Choose a campus', { locationId: 'Required' });
      const made = await tx.galleryItem.create({
        data: {
          ...data, schoolId,
          fileName: file.fileName, mimeType: file.mimeType, size: file.size, storageKey, uploadedBy: auth.userId,
        },
      });
      await record(tx, auth, { action: 'gallery.added', entityType: 'gallery_item', entityId: made.id, metadata: { kind: made.kind, title: made.title } });
      return publicItem(made);
    });
  } catch (error) {
    await storage.delete(storageKey);
    throw error;
  }
}

export async function mediaFile(auth, id) {
  const item = await withTenant(auth.schoolId, async (tx) =>
    tx.galleryItem.findFirst({ where: { schoolId: auth.schoolId, id, AND: [await visibleMedia(tx, auth)] } }),
  );
  if (!item) throw notFound('File');
  return { body: await storage.get(item.storageKey), mimeType: item.mimeType, fileName: item.fileName };
}

export const setPublished = (auth, id, published) =>
  withTenant(auth.schoolId, async (tx) => {
    const { count } = await tx.galleryItem.updateMany({ where: { schoolId: auth.schoolId, id }, data: { published } });
    if (!count) throw notFound('File');
    await record(tx, auth, { action: published ? 'gallery.published' : 'gallery.hidden', entityType: 'gallery_item', entityId: id });
  });

export async function removeMedia(auth, id) {
  const storageKey = await withTenant(auth.schoolId, async (tx) => {
    const item = await tx.galleryItem.findFirst({ where: { schoolId: auth.schoolId, id } });
    if (!item) throw notFound('File');
    await tx.galleryItem.delete({ where: { id } });
    await record(tx, auth, { action: 'gallery.removed', entityType: 'gallery_item', entityId: id, metadata: { title: item.title } });
    return item.storageKey;
  });
  await storage.delete(storageKey);
}
