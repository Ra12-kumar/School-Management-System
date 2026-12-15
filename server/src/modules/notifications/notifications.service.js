import { findSchoolOfMessage, withTenant } from '../../db/index.js';
import { today } from '../../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { toPaise, fromPaise } from '../../utils/money.js';
import { record } from '../audit/audit.service.js';
import { assignmentsOf, sectionName, sectionsWithClass } from '../common/teaching.js';
import { balanceSql } from '../fees/fees.ledger.js';
import { visibleStudent } from '../students/students.access.js';
import { amountText, notifyStudents, notifyUsers } from './notify.js';
import { providers } from './providers.js';
import { publishAfterCommit } from './queue.js';
import { CHANNELS, render, TEMPLATES } from './templates.js';

export const MANAGE = 'notifications.manage';

/* The signed in user's own messages */

const own = (auth) => ({ schoolId: auth.schoolId, userId: auth.userId, channel: 'IN_APP' });

export const inbox = (auth, { page, pageSize }) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: await tx.notification.findMany({
      where: own(auth),
      select: { id: true, subject: true, body: true, createdAt: true, readAt: true, studentId: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    total: await tx.notification.count({ where: own(auth) }),
    unread: await tx.notification.count({ where: { ...own(auth), readAt: null } }),
    page,
    pageSize,
  }));

export const markRead = (auth, ids) =>
  withTenant(auth.schoolId, (tx) =>
    tx.notification.updateMany({ where: { ...own(auth), ...(ids && { id: { in: ids } }), readAt: null }, data: { readAt: new Date(), status: 'READ' } }),
  );

/* Office */

export const channels = () => CHANNELS.map((c) => ({ channel: c, configured: c === 'IN_APP' || providers[c].configured() }));

export const log = (auth, { page, pageSize, status, channel }) =>
  withTenant(auth.schoolId, async (tx) => {
    const where = { schoolId: auth.schoolId, ...(status && { status }), ...(channel && { channel }) };
    const items = await tx.notification.findMany({
      where,
      include: { logs: { orderBy: { createdAt: 'asc' }, select: { status: true, detail: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: items.map(({ variables, dedupeKey, ...n }) => n), total: await tx.notification.count({ where }), page, pageSize, channels: channels() };
  });

async function change(auth, ids, from, data, action) {
  return withTenant(auth.schoolId, async (tx) => {
    const { count } = await tx.notification.updateMany({ where: { schoolId: auth.schoolId, id: { in: ids }, status: { in: from } }, data });
    await record(tx, auth, { action, entityType: 'school', entityId: auth.schoolId, metadata: { count } });
    if (data.status === 'QUEUED') publishAfterCommit(auth.schoolId);
    return { count };
  });
}

export const approve = (auth, ids) => change(auth, ids, ['PENDING_APPROVAL'], { status: 'QUEUED', nextAttemptAt: new Date() }, 'notification.approved');
export const cancel = (auth, ids) => change(auth, ids, ['PENDING_APPROVAL', 'QUEUED'], { status: 'CANCELLED' }, 'notification.cancelled');
export const retry = (auth, ids) =>
  change(auth, ids, ['FAILED', 'NOT_CONFIGURED'], { status: 'QUEUED', attempts: 0, nextAttemptAt: new Date(), error: null }, 'notification.retried');

/* Templates */

export const templates = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const rows = await tx.notificationTemplate.findMany({ where: { schoolId: auth.schoolId } });
    return {
      channels: channels(),
      items: Object.entries(TEMPLATES).map(([key, base]) => ({
        key,
        title: base.title,
        variables: base.variables,
        defaultBody: base.body,
        channels: Object.fromEntries(rows.filter((r) => r.key === key).map(({ channel, subject, body, providerName, isActive, requiresApproval }) => [channel, { subject, body, providerName, isActive, requiresApproval }])),
      })),
    };
  });

function checkTemplate(key, body) {
  const base = TEMPLATES[key];
  if (!base) throw notFound('Template');
  const unknown = [...body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).filter((v) => !base.variables.includes(v));
  if (unknown.length) throw badRequest(`Unknown field: ${unknown.join(', ')}`);
  return base;
}

export const preview = (key, body) => {
  const base = checkTemplate(key, body);
  return { body: render(body, Object.fromEntries(base.variables.map((v) => [v, `[${v}]`]))) };
};

export const saveTemplate = (auth, key, channel, data) =>
  withTenant(auth.schoolId, async (tx) => {
    checkTemplate(key, data.body);
    const { schoolId } = auth;
    const row = await tx.notificationTemplate.upsert({
      where: { schoolId_key_channel: { schoolId, key, channel } },
      create: { ...data, schoolId, key, channel },
      update: data,
    });
    await record(tx, auth, { action: 'notification.template_saved', entityType: 'notification_template', entityId: row.id, metadata: { key, channel } });
    return row;
  });

/* Sending on purpose */

// One reminder per student per day, whoever presses the button or runs the job.
export async function queueFeeReminders(tx, schoolId, { studentIds } = {}) {
  const now = today();
  const owing = await tx.$queryRaw`
    SELECT b.student_id AS id, SUM(b.balance) AS amount, MIN(b.due_date) AS due
    FROM (${balanceSql(schoolId)}) b
    WHERE b.balance > 0 AND b.due_date + b.grace_days < ${now}::date
    GROUP BY b.student_id`;
  const wanted = studentIds ? owing.filter((o) => studentIds.includes(o.id)) : owing;
  const byId = new Map(wanted.map((o) => [o.id, o]));
  return notifyStudents(
    tx, schoolId, 'fee_reminder', [...byId.keys()],
    (student) => {
      const o = byId.get(student.id);
      return { amount: amountText(fromPaise(toPaise(o.amount))), dueDate: o.due.toISOString().slice(0, 10) };
    },
    { dedupe: now.toISOString().slice(0, 10) },
  );
}

export const feeReminders = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const queued = await queueFeeReminders(tx, auth.schoolId, data);
    await record(tx, auth, { action: 'notification.fee_reminders', entityType: 'school', entityId: auth.schoolId, metadata: { queued } });
    return { queued };
  });

// A teacher's report to the parents of one student.
export const progressReport = (auth, studentId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await visibleStudent(tx, auth, studentId, { select: { id: true } });
    const enrolment = await tx.enrollment.findFirst({
      where: { schoolId, studentId, academicYear: { isCurrent: true } },
      include: { section: { include: { schoolClass: true } } },
    });
    const marks = await tx.studentAttendance.groupBy({ by: ['status'], where: { schoolId, studentId }, _count: true });
    const days = marks.reduce((n, m) => n + m._count, 0);
    const attended = marks.filter((m) => m.status !== 'ABSENT').reduce((n, m) => n + m._count, 0);
    const card = await tx.reportCard.findFirst({ where: { schoolId, studentId }, include: { exam: true }, orderBy: { createdAt: 'desc' } });
    const queued = await notifyStudents(tx, schoolId, 'progress_report', [studentId], {
      className: enrolment ? sectionName(enrolment.section) : 'not enrolled',
      subject: data.subject || 'General',
      attendance: days ? `${Math.round((attended / days) * 100)}% of ${days} days` : 'not recorded',
      marks: card ? `${card.exam.name} ${Number(card.percentage)}%` : 'no published results',
      remarks: data.remarks,
      improvement: data.improvement || 'nothing to add',
      teacherName: auth.fullName,
    });
    await record(tx, auth, { action: 'notification.progress_report', entityType: 'student', entityId: studentId, metadata: { queued } });
    return { queued };
  });

/* Announcements */

async function audienceUsers(tx, schoolId, audience, sectionId) {
  if (audience === 'SECTION') {
    const students = await tx.enrollment.findMany({ where: { schoolId, sectionId, academicYear: { isCurrent: true }, status: 'ENROLLED' }, select: { studentId: true } });
    return { studentIds: students.map((s) => s.studentId) };
  }
  const roleKeys = { STAFF: ['teacher', 'staff'], PARENTS: ['parent'], STUDENTS: ['student'] }[audience];
  const users = await tx.user.findMany({
    where: { schoolId, status: { not: 'DISABLED' }, ...(roleKeys && { userRoles: { some: { role: { key: { in: roleKeys } } } } }) },
    select: { id: true },
  });
  return { userIds: users.map((u) => u.id) };
}

export const announce = (auth, { title, body, audience, sectionId }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (!auth.permissions.has(MANAGE)) {
      // Teachers may announce to their own sections only.
      const mine = auth.roles.includes('teacher') ? await assignmentsOf(tx, auth) : [];
      if (audience !== 'SECTION' || !mine.some((a) => a.sectionId === sectionId)) throw forbidden('You can announce to your own sections only');
    }
    if (audience === 'SECTION') {
      if (!sectionId) throw badRequest('Choose a section');
      if (!(await sectionsWithClass(tx, schoolId, { id: sectionId })).length) throw badRequest('Unknown section');
    }
    const made = await tx.announcement.create({
      data: { schoolId, title, body, audience, sectionId: audience === 'SECTION' ? sectionId : null, authorId: auth.userId, authorName: auth.fullName },
    });
    const target = await audienceUsers(tx, schoolId, audience, sectionId);
    const variables = { title, message: body };
    const queued = target.studentIds
      ? await notifyStudents(tx, schoolId, 'announcement', target.studentIds, variables, { dedupe: made.id })
      : await notifyUsers(tx, schoolId, 'announcement', target.userIds, variables, { dedupe: made.id });
    await record(tx, auth, { action: 'announcement.published', entityType: 'announcement', entityId: made.id, metadata: { audience, queued } });
    return { ...made, queued };
  });

// Each person sees the announcements addressed to them. Office staff see all.
export async function announcementsFor(tx, auth, take = 50) {
  const { schoolId, userId, roles, permissions } = auth;
  if (permissions.has(MANAGE)) return tx.announcement.findMany({ where: { schoolId }, orderBy: { createdAt: 'desc' }, take });
  const audiences = ['ALL'];
  if (roles.includes('teacher') || roles.includes('staff')) audiences.push('STAFF');
  if (roles.includes('parent')) audiences.push('PARENTS');
  if (roles.includes('student')) audiences.push('STUDENTS');
  const sections = new Set();
  if (roles.includes('teacher')) for (const a of await assignmentsOf(tx, auth)) sections.add(a.sectionId);
  const enrolments = await tx.enrollment.findMany({
    where: { schoolId, academicYear: { isCurrent: true }, status: 'ENROLLED', student: { OR: [{ userId }, { parentStudentLinks: { some: { parent: { userId } } } }] } },
    select: { sectionId: true },
  });
  for (const e of enrolments) sections.add(e.sectionId);
  return tx.announcement.findMany({
    where: { schoolId, OR: [{ audience: { in: audiences } }, { sectionId: { in: [...sections] } }, { authorId: userId }] },
    orderBy: { createdAt: 'desc' },
    take,
  });
}

export const announcements = (auth) => withTenant(auth.schoolId, async (tx) => ({ items: await announcementsFor(tx, auth) }));

/* Provider callbacks */

const WHATSAPP_STATUS = { sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' };
const RANK = { SENDING: 0, SENT: 1, DELIVERED: 2, READ: 3 };

export async function whatsappStatus({ id, status, errors }) {
  const next = WHATSAPP_STATUS[status];
  const schoolId = next && (await findSchoolOfMessage(id));
  if (!schoolId) return false;
  return withTenant(schoolId, async (tx) => {
    const row = await tx.notification.findFirst({ where: { schoolId, providerMessageId: id, channel: 'WHATSAPP' } });
    // Callbacks can arrive out of order; a message never goes backwards.
    if (!row || (next !== 'FAILED' && (RANK[next] ?? 0) <= (RANK[row.status] ?? 0))) return false;
    const detail = errors?.[0]?.title?.slice(0, 300);
    await tx.notification.update({
      where: { id: row.id },
      data: {
        status: next,
        ...(next === 'DELIVERED' && { deliveredAt: new Date() }),
        ...(next === 'READ' && { readAt: new Date(), deliveredAt: row.deliveredAt ?? new Date() }),
        ...(next === 'FAILED' && { error: detail ?? 'Reported as failed' }),
      },
    });
    await tx.communicationLog.create({ data: { schoolId, notificationId: row.id, status: next, detail } });
    return true;
  });
}

export function requireStatus(found) {
  if (!found) throw conflict('Nothing to change');
}
