// Writes messages to the outbox inside the caller's transaction, so nothing is queued for
// a change that did not happen. Sending is done later by the dispatcher.
import { rupees } from '../../utils/money.js';
import { publishAfterCommit } from './queue.js';
import { render, TEMPLATES } from './templates.js';

async function templatesFor(tx, schoolId, key) {
  const base = TEMPLATES[key];
  const rows = await tx.notificationTemplate.findMany({ where: { schoolId, key } });
  return (channel) => {
    const own = rows.find((r) => r.channel === channel);
    return {
      subject: own?.subject || base.title,
      body: own?.body || base.body,
      providerName: own?.providerName ?? null,
      isActive: own?.isActive ?? true,
      requiresApproval: own?.requiresApproval ?? false,
    };
  };
}

// The people who should hear about a student: the student and linked parents.
async function studentAudience(tx, schoolId, studentIds) {
  const students = await tx.student.findMany({
    where: { schoolId, id: { in: studentIds } },
    include: {
      user: { select: { id: true, email: true, status: true } },
      parentStudentLinks: { include: { parent: { include: { user: { select: { id: true, email: true, status: true, phone: true } } } } } },
    },
  });
  return students.map((s) => ({
    student: s,
    people: [
      ...(s.user ? [{ userId: s.user.id }] : []),
      ...s.parentStudentLinks.map(({ parent }) => ({
        userId: parent.userId,
        email: parent.allowEmail ? parent.user.email : null,
        sms: parent.allowSms ? parent.phone ?? parent.user.phone : null,
        whatsapp: parent.allowWhatsapp ? parent.phone ?? parent.user.phone : null,
      })),
    ],
  }));
}

async function insert(tx, schoolId, key, template, people, variables, { studentId, dedupe }) {
  const rows = [];
  for (const person of people) {
    const targets = [['IN_APP', person.userId], ['EMAIL', person.email], ['SMS', person.sms], ['WHATSAPP', person.whatsapp]];
    for (const [channel, recipient] of targets) {
      const t = template(channel);
      if (!recipient || !t.isActive) continue;
      const inApp = channel === 'IN_APP';
      rows.push({
        schoolId,
        userId: person.userId,
        studentId,
        channel,
        recipient,
        templateKey: key,
        subject: render(t.subject, variables).slice(0, 160),
        body: render(t.body, variables),
        // Ordered values, which WhatsApp templates take as positional parameters.
        variables: TEMPLATES[key].variables.map((name) => String(variables[name] ?? '')),
        // An in app message is delivered by being stored.
        status: inApp ? 'DELIVERED' : t.requiresApproval ? 'PENDING_APPROVAL' : 'QUEUED',
        deliveredAt: inApp ? new Date() : null,
        dedupeKey: dedupe ? `${key}:${dedupe}:${channel}:${person.userId ?? recipient}`.slice(0, 160) : null,
      });
    }
  }
  if (!rows.length) return 0;
  const { count } = await tx.notification.createMany({ data: rows, skipDuplicates: true });
  publishAfterCommit(schoolId);
  return count;
}

const schoolNameOf = async (tx, schoolId) => (await tx.school.findUnique({ where: { id: schoolId }, select: { name: true } })).name;

// variables may be an object, or a function of the student for per student values.
export async function notifyStudents(tx, schoolId, key, studentIds, variables, { dedupe } = {}) {
  if (!studentIds.length) return 0;
  const template = await templatesFor(tx, schoolId, key);
  const schoolName = await schoolNameOf(tx, schoolId);
  let queued = 0;
  for (const { student, people } of await studentAudience(tx, schoolId, studentIds)) {
    const own = typeof variables === 'function' ? await variables(student) : variables;
    queued += await insert(
      tx, schoolId, key, template, people,
      { schoolName, studentName: student.fullName, studentCode: student.studentCode, ...own },
      { studentId: student.id, dedupe: dedupe && `${dedupe}:${student.id}` },
    );
  }
  return queued;
}

// Used for staff and for school wide messages. Parents among them also get the channels they chose.
export async function notifyUsers(tx, schoolId, key, userIds, variables, { dedupe } = {}) {
  if (!userIds.length) return 0;
  const template = await templatesFor(tx, schoolId, key);
  const users = await tx.user.findMany({ where: { schoolId, id: { in: userIds }, status: { not: 'DISABLED' } }, select: { id: true, email: true, phone: true } });
  const parents = await tx.parentAccount.findMany({ where: { schoolId, userId: { in: userIds } } });
  const consent = new Map(parents.map((p) => [p.userId, p]));
  const schoolName = await schoolNameOf(tx, schoolId);
  const people = users.map((u) => {
    const p = consent.get(u.id);
    return {
      userId: u.id,
      email: p?.allowEmail ? u.email : null,
      sms: p?.allowSms ? p.phone ?? u.phone : null,
      whatsapp: p?.allowWhatsapp ? p.phone ?? u.phone : null,
    };
  });
  return insert(tx, schoolId, key, template, people, { schoolName, ...variables }, { dedupe });
}

export const amountText = (value) => rupees(value).replace('Rs ', '');
