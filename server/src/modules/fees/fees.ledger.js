// The only place balances are worked out: charge, less discounts, less money allocated by
// payments that still stand. Refunds are negative allocations, so they are already counted.
import { Prisma } from '@prisma/client';
import { today } from '../../utils/dates.js';
import { fromPaise, toPaise } from '../../utils/money.js';

export const balanceSql = (schoolId) => Prisma.sql`
  SELECT o.id, o.student_id, o.academic_year_id, o.class_id, o.category_id, o.period_key, o.title, o.due_date,
         o.status::text AS status, o.amount, o.late_fee, o.grace_days, o.created_at,
         COALESCE(d.total, 0) AS discount, COALESCE(a.total, 0) AS paid,
         CASE WHEN o.status = 'OPEN' THEN o.amount - COALESCE(d.total, 0) - COALESCE(a.total, 0) ELSE 0 END AS balance
  FROM student_fee_obligations o
  LEFT JOIN (SELECT obligation_id, SUM(amount) AS total FROM fee_discounts WHERE revoked_at IS NULL GROUP BY obligation_id) d
    ON d.obligation_id = o.id
  LEFT JOIN (SELECT al.obligation_id, SUM(al.amount) AS total FROM fee_payment_allocations al
             JOIN fee_payments p ON p.id = al.payment_id AND p.status = 'SUCCEEDED' GROUP BY al.obligation_id) a
    ON a.obligation_id = o.id
  WHERE o.school_id = ${schoolId}::uuid`;

const DAY = 86_400_000;

function stateOf(row, now) {
  if (row.status === 'CANCELLED') return 'CANCELLED';
  if (toPaise(row.balance) <= 0) return 'PAID';
  if (row.due_date.getTime() + row.grace_days * DAY < now.getTime()) return 'OVERDUE';
  if (toPaise(row.paid) > 0) return 'PARTIAL';
  return row.due_date <= now ? 'DUE' : 'UPCOMING';
}

export async function obligationsOf(tx, schoolId, studentId) {
  const rows = await tx.$queryRaw`
    SELECT * FROM (${balanceSql(schoolId)}) b WHERE b.student_id = ${studentId}::uuid ORDER BY b.due_date, b.created_at, b.title, b.id`;
  const now = today();
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    academicYearId: r.academic_year_id,
    dueDate: r.due_date,
    amount: fromPaise(toPaise(r.amount)),
    discount: fromPaise(toPaise(r.discount)),
    paid: fromPaise(toPaise(r.paid)),
    balance: fromPaise(toPaise(r.balance)),
    state: stateOf(r, now),
    lateFee: fromPaise(toPaise(r.late_fee)),
    graceDays: r.grace_days,
    isLateFee: r.period_key.startsWith('late:'),
  }));
}

export function totalsOf(obligations) {
  const open = obligations.filter((o) => o.state !== 'CANCELLED');
  const sum = (list, key) => fromPaise(list.reduce((n, o) => n + toPaise(o[key]), 0));
  return {
    assigned: sum(open, 'amount'),
    discount: sum(open, 'discount'),
    paid: sum(open, 'paid'),
    pending: sum(open, 'balance'),
    overdue: sum(open.filter((o) => o.state === 'OVERDUE'), 'balance'),
    lateCharges: sum(open.filter((o) => o.isLateFee), 'amount'),
  };
}
