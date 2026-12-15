// Every figure on the dashboard is worked out here from the records themselves.
// Money comes from the same balance query as the fee ledger.
import { Prisma } from '@prisma/client';
import { withTenant } from '../../db/index.js';
import { isoDate, today } from '../../utils/dates.js';
import { badRequest } from '../../utils/errors.js';
import { fromPaise, toPaise } from '../../utils/money.js';
import { balanceSql } from '../fees/fees.ledger.js';

const money = (v) => fromPaise(toPaise(v ?? 0));
const number = (v) => Number(v ?? 0);

async function context(tx, schoolId, { academicYearId, classId, sectionId, date }) {
  const year = academicYearId
    ? await tx.academicYear.findUnique({ where: { schoolId_id: { schoolId, id: academicYearId } } })
    : await tx.academicYear.findFirst({ where: { schoolId }, orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] });
  if (academicYearId && !year) throw badRequest('Unknown academic year');
  const day = date ?? today();
  const filtered = Boolean(classId || sectionId);

  // Narrows any student related query to the chosen class and section in the chosen year.
  const inScope = (column) =>
    filtered
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM student_academic_enrollments se WHERE se.student_id = ${column}
          AND se.academic_year_id = ${year?.id ?? null}::uuid
          ${classId ? Prisma.sql`AND se.class_id = ${classId}::uuid` : Prisma.empty}
          ${sectionId ? Prisma.sql`AND se.section_id = ${sectionId}::uuid` : Prisma.empty})`
      : Prisma.empty;

  return { year, day, inScope, classId, sectionId };
}

const stateFilter = {
  PENDING: () => Prisma.sql`AND b.balance > 0`,
  OVERDUE: (now) => Prisma.sql`AND b.balance > 0 AND b.due_date + b.grace_days < ${now}::date`,
  PARTIAL: () => Prisma.sql`AND b.balance > 0 AND b.paid > 0`,
};

async function people(tx, schoolId, ctx) {
  const { year, day, inScope } = ctx;
  const [row] = await tx.$queryRaw`
    SELECT
      (SELECT COUNT(*) FROM students s WHERE s.school_id = ${schoolId}::uuid AND s.status = 'ACTIVE' ${inScope(Prisma.sql`s.id`)}) AS students,
      (SELECT COUNT(*) FROM teachers WHERE school_id = ${schoolId}::uuid AND status = 'ACTIVE') AS teachers,
      (SELECT COUNT(*) FROM working_staff WHERE school_id = ${schoolId}::uuid AND status = 'ACTIVE') AS staff,
      (SELECT COUNT(*) FROM classes WHERE school_id = ${schoolId}::uuid) AS classes,
      (SELECT COUNT(*) FROM subjects WHERE school_id = ${schoolId}::uuid) AS subjects,
      (SELECT COUNT(*) FROM admissions WHERE school_id = ${schoolId}::uuid AND status NOT IN ('ENROLLED', 'REJECTED')) AS "pendingAdmissions"`;
  const [today_] = await tx.$queryRaw`
    SELECT COUNT(*) AS marked,
           COUNT(*) FILTER (WHERE a.status = 'PRESENT') AS present,
           COUNT(*) FILTER (WHERE a.status = 'LATE') AS late,
           COUNT(*) FILTER (WHERE a.status = 'ABSENT') AS absent
    FROM student_attendance a WHERE a.school_id = ${schoolId}::uuid AND a.date = ${day}::date ${inScope(Prisma.sql`a.student_id`)}`;

  const classStudents = await tx.$queryRaw`
    SELECT c.name AS label, COUNT(e.id) AS value
    FROM classes c LEFT JOIN student_academic_enrollments e
      ON e.class_id = c.id AND e.status = 'ENROLLED' AND e.academic_year_id = ${year?.id ?? null}::uuid
    WHERE c.school_id = ${schoolId}::uuid GROUP BY c.id ORDER BY c.sort_order, c.name`;
  const subjectTeachers = await tx.$queryRaw`
    SELECT s.name AS label, COUNT(DISTINCT t.teacher_id) AS value
    FROM subjects s LEFT JOIN teacher_assignments t ON t.subject_id = s.id AND t.academic_year_id = ${year?.id ?? null}::uuid
    WHERE s.school_id = ${schoolId}::uuid GROUP BY s.id ORDER BY 2 DESC, s.name`;
  const attendanceTrend = await tx.$queryRaw`
    SELECT * FROM (
      SELECT a.date, ROUND(100.0 * COUNT(*) FILTER (WHERE a.status <> 'ABSENT') / COUNT(*), 1) AS value
      FROM student_attendance a WHERE a.school_id = ${schoolId}::uuid AND a.date <= ${day}::date AND a.date > ${day}::date - 90 ${inScope(Prisma.sql`a.student_id`)}
      GROUP BY a.date ORDER BY a.date DESC LIMIT 30) t ORDER BY date`;
  const admissionTrend = await tx.$queryRaw`
    SELECT to_char(s.admission_date, 'YYYY-MM') AS label, COUNT(*) AS value
    FROM students s
    WHERE s.school_id = ${schoolId}::uuid AND s.admission_date > (date_trunc('month', ${day}::date) - interval '12 months')
      AND s.admission_date <= ${day}::date ${inScope(Prisma.sql`s.id`)}
    GROUP BY 1 ORDER BY 1`;
  const performanceTrend = await tx.$queryRaw`
    SELECT e.name AS label, ROUND(AVG(r.percentage), 1) AS value
    FROM report_cards r JOIN examinations e ON e.id = r.exam_id
    WHERE r.school_id = ${schoolId}::uuid AND e.academic_year_id = ${year?.id ?? null}::uuid ${inScope(Prisma.sql`r.student_id`)}
    GROUP BY e.id ORDER BY MIN(e.published_at)`;

  const recentAdmissions = await tx.$queryRaw`
    SELECT s.id, s.full_name AS name, s.student_code AS code, to_char(s.admission_date, 'YYYY-MM-DD') AS date
    FROM students s WHERE s.school_id = ${schoolId}::uuid ${inScope(Prisma.sql`s.id`)}
    ORDER BY s.admission_date DESC, s.created_at DESC LIMIT 8`;
  const absentStudents = await tx.$queryRaw`
    SELECT s.id, s.full_name AS name, s.student_code AS code, c.name || ' ' || sec.name AS section
    FROM student_attendance a
    JOIN students s ON s.id = a.student_id
    JOIN sections sec ON sec.id = a.section_id
    JOIN classes c ON c.id = sec.class_id
    WHERE a.school_id = ${schoolId}::uuid AND a.date = ${day}::date AND a.status = 'ABSENT' ${inScope(Prisma.sql`a.student_id`)}
    ORDER BY 4, 2 LIMIT 50`;
  const upcomingExams = await tx.$queryRaw`
    SELECT p.id, e.name AS exam, su.name AS subject, c.name AS "className", to_char(p.date, 'YYYY-MM-DD') AS date
    FROM examination_subjects p
    JOIN examinations e ON e.id = p.exam_id
    JOIN subjects su ON su.id = p.subject_id
    JOIN classes c ON c.id = p.class_id
    WHERE p.school_id = ${schoolId}::uuid AND p.date >= ${day}::date ${ctx.classId ? Prisma.sql`AND p.class_id = ${ctx.classId}::uuid` : Prisma.empty}
    ORDER BY p.date LIMIT 8`;
  const upcomingEvents = await tx.$queryRaw`
    SELECT id, title, type, to_char(starts_on, 'YYYY-MM-DD') AS date FROM events
    WHERE school_id = ${schoolId}::uuid AND published AND ends_on >= ${day}::date ORDER BY starts_on LIMIT 8`;

  const counted = (rows) => rows.map((r) => ({ label: r.label, value: number(r.value) }));
  const marked = number(today_.marked);
  return {
    cards: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, number(v)])),
    attendanceToday: {
      marked, present: number(today_.present), late: number(today_.late), absent: number(today_.absent),
      percentage: marked ? Math.round((1000 * (marked - number(today_.absent))) / marked) / 10 : null,
    },
    charts: {
      classStudents: counted(classStudents),
      subjectTeachers: counted(subjectTeachers),
      attendanceTrend: attendanceTrend.map((r) => ({ label: isoDate(r.date), value: number(r.value) })),
      admissionTrend: counted(admissionTrend),
      performanceTrend: counted(performanceTrend),
    },
    tables: { recentAdmissions, absentStudents, upcomingExams, upcomingEvents },
  };
}

async function finances(tx, schoolId, ctx, paymentStatus) {
  const { year, day, inScope, classId } = ctx;
  const now = today();
  const yearFilter = year ? Prisma.sql`AND b.academic_year_id = ${year.id}::uuid` : Prisma.empty;
  const classFilter = classId ? Prisma.sql`AND b.class_id = ${classId}::uuid` : Prisma.empty;
  const ledger = Prisma.sql`(${balanceSql(schoolId)}) b WHERE TRUE ${yearFilter} ${classFilter} ${inScope(Prisma.sql`b.student_id`)}`;
  // Receipts count in the month the money arrived, refunds in the month it left.
  const cash = Prisma.sql`
    SELECT p.paid_on AS day, p.amount, p.student_id FROM fee_payments p WHERE p.school_id = ${schoolId}::uuid AND p.status = 'SUCCEEDED' ${inScope(Prisma.sql`p.student_id`)}
    UNION ALL
    SELECT (r.created_at AT TIME ZONE 'Asia/Kolkata')::date, -r.amount, p.student_id
    FROM payment_refunds r JOIN fee_payments p ON p.id = r.payment_id WHERE r.school_id = ${schoolId}::uuid ${inScope(Prisma.sql`p.student_id`)}`;
  const from = year?.startDate ?? new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  const to = year?.endDate ?? day;

  const [totals] = await tx.$queryRaw`
    SELECT COALESCE(SUM(b.paid), 0) AS collected, COALESCE(SUM(b.balance), 0) AS pending,
           COALESCE(SUM(b.balance) FILTER (WHERE b.due_date + b.grace_days < ${now}::date), 0) AS overdue
    FROM ${ledger}`;
  const [revenue] = await tx.$queryRaw`
    SELECT COALESCE(SUM(amount) FILTER (WHERE day >= date_trunc('month', ${day}::date) AND day < date_trunc('month', ${day}::date) + interval '1 month'), 0) AS month,
           COALESCE(SUM(amount) FILTER (WHERE day BETWEEN ${from}::date AND ${to}::date), 0) AS year
    FROM (${cash}) t`;
  const revenueTrend = await tx.$queryRaw`
    SELECT to_char(m, 'YYYY-MM') AS label, COALESCE(SUM(t.amount), 0) AS value
    FROM generate_series(date_trunc('month', ${day}::date) - interval '11 months', date_trunc('month', ${day}::date), interval '1 month') m
    LEFT JOIN (${cash}) t ON date_trunc('month', t.day) = m
    GROUP BY m ORDER BY m`;
  const feeTrend = await tx.$queryRaw`
    SELECT to_char(b.due_date, 'YYYY-MM') AS label,
           COALESCE(SUM(b.amount - b.discount) FILTER (WHERE b.status = 'OPEN'), 0) AS charged, COALESCE(SUM(b.paid), 0) AS paid
    FROM ${ledger} GROUP BY 1 ORDER BY 1`;
  const pendingByClass = await tx.$queryRaw`
    SELECT c.name AS label, SUM(x.balance) AS value
    FROM (SELECT b.class_id, b.balance FROM ${ledger}) x JOIN classes c ON c.id = x.class_id
    GROUP BY c.id HAVING SUM(x.balance) > 0 ORDER BY c.sort_order, c.name`;

  const status = stateFilter[paymentStatus]?.(now) ?? Prisma.sql`AND b.balance > 0`;
  const pendingPayments = await tx.$queryRaw`
    SELECT s.id, s.full_name AS name, s.student_code AS code, SUM(b.balance) AS amount, to_char(MIN(b.due_date), 'YYYY-MM-DD') AS "oldestDue"
    FROM (SELECT * FROM ${ledger} ${status}) b JOIN students s ON s.id = b.student_id
    GROUP BY s.id ORDER BY 4 DESC, s.full_name LIMIT 10`;
  const recentCollections = await tx.$queryRaw`
    SELECT p.id, p.receipt_no AS "receiptNo", s.full_name AS name, p.amount, p.method::text AS method, to_char(p.paid_on, 'YYYY-MM-DD') AS date
    FROM fee_payments p JOIN students s ON s.id = p.student_id
    WHERE p.school_id = ${schoolId}::uuid AND p.status = 'SUCCEEDED' ${inScope(Prisma.sql`p.student_id`)}
    ORDER BY p.created_at DESC LIMIT 8`;

  return {
    cards: {
      monthlyRevenue: money(revenue.month), annualRevenue: money(revenue.year),
      pending: money(totals.pending), overdue: money(totals.overdue), collected: money(totals.collected),
    },
    charts: {
      revenueTrend: revenueTrend.map((r) => ({ label: r.label, value: number(r.value) })),
      feeTrend: feeTrend.map((r) => ({ label: r.label, charged: number(r.charged), paid: number(r.paid) })),
      pendingByClass: pendingByClass.map((r) => ({ label: r.label, value: number(r.value) })),
    },
    tables: {
      pendingPayments: pendingPayments.map((r) => ({ ...r, amount: money(r.amount) })),
      recentCollections: recentCollections.map((r) => ({ ...r, amount: money(r.amount) })),
    },
  };
}

export const dashboard = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId, permissions } = auth;
    const ctx = await context(tx, schoolId, filters);
    const base = await people(tx, schoolId, ctx);
    const cashVisible = permissions.has('fees.reports');
    const fees = cashVisible ? await finances(tx, schoolId, ctx, filters.paymentStatus) : null;
    return {
      date: isoDate(ctx.day),
      academicYear: ctx.year ? { id: ctx.year.id, name: ctx.year.name } : null,
      financeVisible: cashVisible,
      cards: { ...base.cards, ...fees?.cards },
      attendanceToday: base.attendanceToday,
      charts: { ...base.charts, ...fees?.charts },
      tables: { ...base.tables, ...fees?.tables },
    };
  });

// One row per section: strength, attendance and the latest published examination result.
export const academicReport = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const { year, classId } = await context(tx, schoolId, filters);
    const rows = await tx.$queryRaw`
      WITH latest AS (
        SELECT DISTINCT ON (r.student_id) r.student_id, r.percentage, r.passed
        FROM report_cards r JOIN examinations e ON e.id = r.exam_id
        WHERE r.school_id = ${schoolId}::uuid AND e.academic_year_id = ${year?.id ?? null}::uuid
        ORDER BY r.student_id, e.published_at DESC),
      seen AS (
        SELECT student_id, COUNT(*) AS days, COUNT(*) FILTER (WHERE status <> 'ABSENT') AS attended
        FROM student_attendance WHERE school_id = ${schoolId}::uuid AND academic_year_id = ${year?.id ?? null}::uuid GROUP BY student_id)
      SELECT c.name AS "className", s.name AS section, COUNT(e.id) AS students,
             ROUND(100.0 * SUM(seen.attended) / NULLIF(SUM(seen.days), 0), 1) AS attendance,
             COUNT(latest.student_id) AS assessed, ROUND(AVG(latest.percentage), 1) AS average,
             COUNT(*) FILTER (WHERE latest.passed) AS passed
      FROM sections s
      JOIN classes c ON c.id = s.class_id
      LEFT JOIN student_academic_enrollments e ON e.section_id = s.id AND e.status = 'ENROLLED' AND e.academic_year_id = ${year?.id ?? null}::uuid
      LEFT JOIN latest ON latest.student_id = e.student_id
      LEFT JOIN seen ON seen.student_id = e.student_id
      WHERE s.school_id = ${schoolId}::uuid ${classId ? Prisma.sql`AND c.id = ${classId}::uuid` : Prisma.empty}
      GROUP BY c.id, s.id ORDER BY c.sort_order, c.name, s.name`;
    return {
      year: year?.name ?? 'No academic year',
      rows: rows.map((r) => ({
        className: r.className,
        section: r.section,
        students: number(r.students),
        attendance: r.attendance == null ? null : number(r.attendance),
        assessed: number(r.assessed),
        average: r.average == null ? null : number(r.average),
        passed: number(r.passed),
      })),
    };
  });
