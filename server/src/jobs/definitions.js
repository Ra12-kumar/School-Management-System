// The scheduled work. Each job acts for one school inside one transaction, so its effects and
// its "succeeded" mark are saved together or not at all.
import { addDays, addMonths, isoDate } from '../utils/dates.js';
import { queueEventReminders } from '../modules/events/events.service.js';
import { applyLateFees } from '../modules/fees/fees.charges.js';
import { notifyStudents, notifyUsers } from '../modules/notifications/notify.js';
import { queueFeeReminders } from '../modules/notifications/notifications.service.js';
import { generateDrafts } from '../modules/payroll/payroll.service.js';
import { fromPaise, rupees, toPaise } from '../utils/money.js';

const month = (date) => isoDate(date).slice(0, 7);

async function holders(tx, schoolId, permission) {
  const users = await tx.user.findMany({
    where: {
      schoolId,
      status: 'ACTIVE',
      userRoles: { some: { role: { OR: [{ key: 'admin' }, { rolePermissions: { some: { permission: { key: permission } } } }] } } },
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

async function financeReport(tx, schoolId, now) {
  const start = addMonths(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), -1);
  const end = addMonths(start, 1);
  const [received] = await tx.$queryRaw`
    SELECT COALESCE((SELECT SUM(amount) FROM fee_payments WHERE school_id = ${schoolId}::uuid AND status = 'SUCCEEDED' AND paid_on >= ${start}::date AND paid_on < ${end}::date), 0)
         - COALESCE((SELECT SUM(amount) FROM payment_refunds WHERE school_id = ${schoolId}::uuid
                     AND (created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${start}::date AND (created_at AT TIME ZONE 'Asia/Kolkata')::date < ${end}::date), 0) AS total`;
  const collected = fromPaise(toPaise(received.total));
  const notified = await notifyUsers(tx, schoolId, 'finance_report', await holders(tx, schoolId, 'fees.reports'),
    { month: month(start), amount: rupees(collected).replace('Rs ', '') }, { dedupe: month(start) });
  return { month: month(start), collected, notified };
}

async function yearReminder(tx, schoolId, now) {
  const current = await tx.academicYear.findFirst({ where: { schoolId, isCurrent: true } });
  if (!current || current.endDate > addDays(now, 30)) return { due: false };
  if (await tx.academicYear.findFirst({ where: { schoolId, startDate: { gt: current.startDate } } })) return { due: false };
  const notified = await notifyUsers(tx, schoolId, 'year_reminder', await holders(tx, schoolId, 'academics.manage'),
    { yearName: current.name, date: isoDate(current.endDate) }, { dedupe: current.id });
  return { due: true, notified };
}

// The same dedupe key as the register itself, so this only fills gaps.
async function absenceNotices(tx, schoolId, now) {
  const rows = await tx.studentAttendance.findMany({ where: { schoolId, date: now, status: 'ABSENT' }, select: { studentId: true } });
  return { queued: await notifyStudents(tx, schoolId, 'absence', rows.map((r) => r.studentId), { date: isoDate(now) }, { dedupe: isoDate(now) }) };
}

async function cleanup(tx, schoolId, now) {
  const sessions = await tx.session.deleteMany({
    where: { schoolId, OR: [{ expiresAt: { lt: addDays(now, -7) } }, { revokedAt: { lt: addDays(now, -30) } }] },
  });
  const links = await tx.passwordToken.deleteMany({ where: { schoolId, expiresAt: { lt: addDays(now, -7) } } });
  const runs = await tx.jobRun.deleteMany({ where: { schoolId, startedAt: { lt: addDays(now, -180) } } });
  return { sessions: sessions.count, links: links.count, runs: runs.count };
}

// cron is read in Asia/Kolkata. period names the run, and is what makes a job happen once.
export const JOBS = {
  late_fees: { title: 'Add late fees to overdue charges', cron: '30 0 * * *', hour: 0, run: async (tx, s, now) => ({ added: await applyLateFees(tx, s, now) }) },
  cleanup: { title: 'Remove expired sessions and links', cron: '0 2 * * *', hour: 2, run: cleanup },
  payroll_drafts: { title: 'Prepare draft salary slips', cron: '0 6 1 * *', hour: 6, monthly: true, run: async (tx, s, now) => ({ created: await generateDrafts(tx, s, month(now)) }) },
  finance_report: { title: 'Monthly fee collection report', cron: '0 7 1 * *', hour: 7, monthly: true, run: financeReport },
  event_reminders: { title: 'Event reminders', cron: '0 8 * * *', hour: 8, run: async (tx, s) => ({ queued: await queueEventReminders(tx, s) }) },
  year_reminder: { title: 'Academic year ending', cron: '30 8 * * *', hour: 8, run: yearReminder },
  fee_reminders: { title: 'Overdue fee reminders', cron: '0 9 * * *', hour: 9, run: async (tx, s) => ({ queued: await queueFeeReminders(tx, s) }) },
  attendance_notices: { title: 'Absence notices not yet sent', cron: '0 17 * * *', hour: 17, run: absenceNotices },
};

export const periodOf = (name, now) => (JOBS[name].monthly ? month(now) : isoDate(now));
