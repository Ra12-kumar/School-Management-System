import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { withTenant } from '../../db/index.js';
import { today } from '../../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { drawTable, pdfBuffer } from '../../utils/export.js';
import { fromPaise, rupees, toPaise } from '../../utils/money.js';
import { record } from '../audit/audit.service.js';
import { applyLateFees, chargeStudent, lockAccount } from './fees.charges.js';
import * as gateway from './fees.gateway.js';
import { balanceSql, obligationsOf, totalsOf } from './fees.ledger.js';
import * as payments from './fees.payments.js';
import { FINANCE } from './fees.permissions.js';

const money = (v) => fromPaise(toPaise(v));
const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });
const isFinance = (auth) => FINANCE.some((p) => auth.permissions.has(p));

// Finance staff reach any student of the school. Otherwise only yourself or your own children.
export async function feeStudent(tx, auth, id) {
  const where = { schoolId: auth.schoolId, id };
  if (!isFinance(auth)) {
    const own = [];
    if (auth.permissions.has('self.read')) own.push({ userId: auth.userId });
    if (auth.permissions.has('children.read')) own.push({ parentStudentLinks: { some: { parent: { userId: auth.userId } } } });
    if (!own.length) throw forbidden();
    where.OR = own;
  }
  const student = await tx.student.findFirst({ where, select: { id: true, fullName: true, studentCode: true, admissionNo: true } });
  if (!student) throw notFound('Student');
  return student;
}

/* Price list */

const structureInclude = {
  academicYear: { select: { name: true } },
  schoolClass: { select: { name: true } },
  items: { include: { category: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
};

async function findStructure(tx, schoolId, id) {
  const row = await tx.feeStructure.findUnique({ ...key(schoolId, id), include: structureInclude });
  if (!row) throw notFound('Fee structure');
  return row;
}

async function requireRefs(tx, schoolId, { academicYearId, classId, items = [] }) {
  if (academicYearId && !(await tx.academicYear.findUnique(key(schoolId, academicYearId)))) throw badRequest('Unknown academic year');
  if (classId && !(await tx.schoolClass.findUnique(key(schoolId, classId)))) throw badRequest('Unknown class');
  const ids = [...new Set(items.map((i) => i.categoryId))];
  if (ids.length && (await tx.feeCategory.count({ where: { schoolId, id: { in: ids } } })) !== ids.length) {
    throw badRequest('Unknown fee category');
  }
}

export const listStructures = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: await tx.feeStructure.findMany({
      where: { schoolId: auth.schoolId, ...filters },
      include: structureInclude,
      orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { name: 'asc' }],
    }),
  }));

export const getStructure = (auth, id) => withTenant(auth.schoolId, (tx) => findStructure(tx, auth.schoolId, id));

export const createStructure = (auth, { items, ...data }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await requireRefs(tx, schoolId, { ...data, items });
    const made = await tx.feeStructure.create({ data: { ...data, schoolId } });
    await tx.feeStructureItem.createMany({ data: items.map((i) => ({ ...i, schoolId, structureId: made.id })) });
    await record(tx, auth, {
      action: 'fee_structure.created', entityType: 'fee_structure', entityId: made.id,
      metadata: { name: data.name, items: items.length },
    });
    return findStructure(tx, schoolId, made.id);
  });

export const updateStructure = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const before = await findStructure(tx, auth.schoolId, id);
    await tx.feeStructure.update({ where: { id }, data });
    await record(tx, auth, {
      action: 'fee_structure.updated', entityType: 'fee_structure', entityId: id,
      metadata: { changes: data, previous: { name: before.name, status: before.status, lateFee: String(before.lateFee), graceDays: before.graceDays } },
    });
    return findStructure(tx, auth.schoolId, id);
  });

export const addItem = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await findStructure(tx, schoolId, id);
    await requireRefs(tx, schoolId, { items: [data] });
    await tx.feeStructureItem.create({ data: { ...data, schoolId, structureId: id } });
    await record(tx, auth, {
      action: 'fee_structure.item_added', entityType: 'fee_structure', entityId: id,
      metadata: { amount: data.amount, frequency: data.frequency },
    });
    return findStructure(tx, schoolId, id);
  });

export const removeItem = (auth, id, itemId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const structure = await findStructure(tx, schoolId, id);
    if (!structure.items.some((i) => i.id === itemId)) throw notFound('Fee item');
    if (await tx.feeObligation.count({ where: { schoolId, structureItemId: itemId } })) {
      throw conflict('Students have already been charged for this item. Cancel those charges or archive the structure.');
    }
    await tx.feeStructureItem.delete({ where: { id: itemId } });
    await record(tx, auth, { action: 'fee_structure.item_removed', entityType: 'fee_structure', entityId: id });
  });

export const assign = (auth, id, { studentIds }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const structure = await findStructure(tx, schoolId, id);
    if (structure.status !== 'ACTIVE') throw conflict('Archived fee structures cannot be assigned');
    const enrolled = await tx.enrollment.findMany({
      where: {
        schoolId, classId: structure.classId, academicYearId: structure.academicYearId, status: 'ENROLLED',
        student: { status: 'ACTIVE' }, ...(studentIds && { studentId: { in: studentIds } }),
      },
      select: { studentId: true },
    });
    let charges = 0;
    for (const { studentId } of enrolled) charges += await chargeStudent(tx, schoolId, { studentId, structure });
    await record(tx, auth, {
      action: 'fee_structure.assigned', entityType: 'fee_structure', entityId: id,
      metadata: { students: enrolled.length, charges },
    });
    return { students: enrolled.length, charges };
  });

/* One student */

export const ledger = (auth, studentId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const student = await feeStudent(tx, auth, studentId);
    const obligations = await obligationsOf(tx, schoolId, studentId);
    const paymentRows = await tx.feePayment.findMany({
      where: { schoolId, studentId },
      include: { refunds: { select: { id: true, amount: true, reason: true, createdAt: true } } },
      orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    });
    const discounts = await tx.feeDiscount.findMany({
      where: { schoolId, obligation: { studentId } },
      include: { obligation: { select: { title: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return {
      student,
      totals: totalsOf(obligations),
      obligations,
      payments: paymentRows.map(({ idempotencyKey, gatewayPaymentId, ...p }) => p),
      discounts,
      onlinePayment: gateway.isConfigured(),
    };
  });

export const addCharge = (auth, studentId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await feeStudent(tx, auth, studentId);
    const enrolment = await tx.enrollment.findFirst({ where: { schoolId, studentId, academicYear: { isCurrent: true } } });
    if (!enrolment) throw conflict('This student has no enrolment in the current academic year');
    if (data.categoryId) await requireRefs(tx, schoolId, { items: [data] });
    const account = await lockAccount(tx, schoolId, studentId);
    const row = await tx.feeObligation.create({
      data: {
        ...data, schoolId, studentId, accountId: account.id, academicYearId: enrolment.academicYearId,
        classId: enrolment.classId, periodKey: `charge:${randomUUID()}`,
      },
    });
    await record(tx, auth, {
      action: 'fee.charge_added', entityType: 'fee_obligation', entityId: row.id,
      metadata: { amount: data.amount, title: data.title },
    });
    return row;
  });

async function lockedObligation(tx, schoolId, id) {
  const row = await tx.feeObligation.findUnique(key(schoolId, id));
  if (!row) throw notFound('Charge');
  await lockAccount(tx, schoolId, row.studentId);
  return (await obligationsOf(tx, schoolId, row.studentId)).find((o) => o.id === id);
}

export const addDiscount = (auth, obligationId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const charge = await lockedObligation(tx, schoolId, obligationId);
    if (toPaise(data.amount) > toPaise(charge.balance)) throw badRequest(`Only ${rupees(charge.balance)} is left on this charge`);
    const row = await tx.feeDiscount.create({ data: { ...data, schoolId, obligationId, createdBy: auth.userId } });
    await record(tx, auth, {
      action: 'fee.discount_added', entityType: 'fee_obligation', entityId: obligationId,
      metadata: { kind: data.kind, amount: data.amount, reason: data.reason },
    });
    return row;
  });

export const revokeDiscount = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const row = await tx.feeDiscount.findUnique(key(schoolId, id));
    if (!row) throw notFound('Discount');
    await lockedObligation(tx, schoolId, row.obligationId);
    const { count } = await tx.feeDiscount.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!count) throw conflict('This discount is already removed');
    await record(tx, auth, {
      action: 'fee.discount_revoked', entityType: 'fee_obligation', entityId: row.obligationId,
      metadata: { amount: String(row.amount) },
    });
  });

export const cancelCharge = (auth, id, { reason }) =>
  withTenant(auth.schoolId, async (tx) => {
    const charge = await lockedObligation(tx, auth.schoolId, id);
    if (charge.state === 'CANCELLED') throw conflict('This charge is already cancelled');
    if (toPaise(charge.paid) !== 0) throw conflict('Money has been paid against this charge. Refund or reverse it first.');
    await tx.feeObligation.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
    await record(tx, auth, { action: 'fee.charge_cancelled', entityType: 'fee_obligation', entityId: id, metadata: { reason } });
  });

export const runLateFees = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const added = await applyLateFees(tx, auth.schoolId);
    await record(tx, auth, { action: 'fee.late_fees_applied', entityType: 'school', entityId: auth.schoolId, metadata: { added } });
    return { added };
  });

/* Payments */

export const pay = (auth, studentId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    await feeStudent(tx, auth, studentId);
    const { payment, replayed } = await payments.recordPayment(tx, auth, studentId, data);
    const { idempotencyKey, ...rest } = payment;
    return { payment: rest, replayed };
  });

export const refund = (auth, id, data) => withTenant(auth.schoolId, (tx) => payments.refundPayment(tx, auth, id, data));
export const reverse = (auth, id, data) => withTenant(auth.schoolId, (tx) => payments.reversePayment(tx, auth, id, data));

export const reconcile = (auth, id, { reconciled }) =>
  withTenant(auth.schoolId, async (tx) => {
    const found = await tx.feePayment.findUnique(key(auth.schoolId, id));
    if (!found) throw notFound('Payment');
    await tx.feePayment.update({ where: { id }, data: { reconciledAt: reconciled ? new Date() : null } });
    await record(tx, auth, {
      action: reconciled ? 'fee.payment_reconciled' : 'fee.payment_unreconciled', entityType: 'fee_payment', entityId: id,
    });
  });

async function paymentRows(tx, schoolId, { method, status, from, to }, page) {
  const where = {
    schoolId,
    ...(method && { method }),
    ...(status && { status }),
    ...((from || to) && { paidOn: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
  };
  const rows = await tx.feePayment.findMany({
    where,
    include: { account: { select: { student: { select: { fullName: true, studentCode: true } } } }, refunds: { select: { amount: true } } },
    orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    ...(page && { skip: (page.page - 1) * page.pageSize, take: page.pageSize }),
  });
  return {
    total: await tx.feePayment.count({ where }),
    items: rows.map(({ account, refunds, idempotencyKey, ...p }) => ({
      ...p,
      studentName: account.student.fullName,
      studentCode: account.student.studentCode,
      refunded: fromPaise(refunds.reduce((n, r) => n + toPaise(r.amount), 0)),
    })),
  };
}

export const listPayments = (auth, { page, pageSize, ...filters }) =>
  withTenant(auth.schoolId, async (tx) => ({ ...(await paymentRows(tx, auth.schoolId, filters, { page, pageSize })), page, pageSize }));

export const exportPayments = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => (await paymentRows(tx, auth.schoolId, filters)).items);

export async function receipt(auth, id) {
  const { payment, student, school, pending } = await withTenant(auth.schoolId, async (tx) => {
    const found = await tx.feePayment.findUnique({
      ...key(auth.schoolId, id),
      include: { allocations: { where: { refundId: null }, include: { obligation: { select: { title: true } } } }, refunds: true },
    });
    if (!found) throw notFound('Payment');
    return {
      payment: found,
      student: await feeStudent(tx, auth, found.studentId),
      school: await tx.school.findUnique({ where: { id: auth.schoolId } }),
      pending: totalsOf(await obligationsOf(tx, auth.schoolId, found.studentId)).pending,
    };
  });
  const body = await pdfBuffer((doc) => {
    doc.font('Helvetica-Bold').fontSize(16).text(school.name);
    doc.font('Helvetica').fontSize(10).text([school.address, school.city, school.state].filter(Boolean).join(', '));
    doc.moveDown().font('Helvetica-Bold').fontSize(13).text(`Fee receipt ${payment.receiptNo}`);
    if (payment.status === 'REVERSED') doc.text(`REVERSED: ${payment.reversalReason}`);
    doc.moveDown(0.5).font('Helvetica').fontSize(10)
      .text(`Student: ${student.fullName} (${student.studentCode})`)
      .text(`Paid on: ${payment.paidOn.toISOString().slice(0, 10)}`)
      .text(`Method: ${payment.method.replace('_', ' ')}${payment.reference ? `, reference ${payment.reference}` : ''}`)
      .moveDown();
    drawTable(
      doc,
      [
        { header: 'Towards', width: 40, value: (r) => r.title },
        { header: 'Amount', width: 15, value: (r) => r.amount },
      ],
      payment.allocations.map((a) => ({ title: a.obligation.title, amount: rupees(a.amount) })),
    );
    doc.moveDown().font('Helvetica-Bold').text(`Amount received: ${rupees(payment.amount)}`);
    for (const r of payment.refunds) doc.font('Helvetica').text(`Refunded ${rupees(r.amount)} on ${r.createdAt.toISOString().slice(0, 10)}`);
    doc.font('Helvetica').text(`Balance outstanding today: ${rupees(pending)}`);
  });
  return { body, mimeType: 'application/pdf', fileName: `${payment.receiptNo}.pdf` };
}

/* Online payment */

export async function createOrder(auth, studentId, { amount }) {
  const paise = toPaise(amount);
  await withTenant(auth.schoolId, async (tx) => {
    await feeStudent(tx, auth, studentId);
    const pending = toPaise(totalsOf(await obligationsOf(tx, auth.schoolId, studentId)).pending);
    if (paise > pending) throw badRequest('The amount is more than the outstanding balance');
  });
  // The call to the provider happens outside any database transaction.
  const made = await gateway.createOrder({ amountPaise: paise, receipt: studentId, notes: { school_id: auth.schoolId } });
  await withTenant(auth.schoolId, (tx) =>
    tx.gatewayOrder.create({
      data: { schoolId: auth.schoolId, studentId, orderId: made.id, amount: fromPaise(paise), createdBy: auth.userId },
    }),
  );
  return { orderId: made.id, amountPaise: paise, currency: 'INR', key: gateway.publicKey() };
}

export async function capturePayment({ schoolId, eventId, type, orderId, paymentId, amountPaise }) {
  try {
    return await withTenant(schoolId, async (tx) => {
      await tx.gatewayEvent.create({ data: { schoolId, eventId, type } });
      const order = await tx.gatewayOrder.findUnique({ where: { schoolId_orderId: { schoolId, orderId } } });
      if (!order || toPaise(order.amount) !== amountPaise) return { ignored: true };
      const actor = { schoolId, userId: null, fullName: 'Payment gateway' };
      await payments.recordPayment(tx, actor, order.studentId, {
        amount: money(order.amount), method: 'ONLINE', reference: paymentId, gatewayPaymentId: paymentId,
        idempotencyKey: `gw:${paymentId}`, allowExcess: true,
      });
      await tx.gatewayOrder.update({ where: { id: order.id }, data: { status: 'PAID' } });
      return { recorded: true };
    });
  } catch (err) {
    // A repeated delivery collides with the unique event or payment id and changes nothing.
    if (err.code === 'P2002') return { duplicate: true };
    throw err;
  }
}

/* Reports */

const filterSql = ({ classId, academicYearId }) => Prisma.sql`
  ${classId ? Prisma.sql`AND b.class_id = ${classId}::uuid` : Prisma.empty}
  ${academicYearId ? Prisma.sql`AND b.academic_year_id = ${academicYearId}::uuid` : Prisma.empty}`;

async function outstandingRows(tx, schoolId, filters, page) {
  const now = today();
  const overdue = Prisma.sql`SUM(CASE WHEN b.due_date + b.grace_days < ${now}::date THEN b.balance ELSE 0 END)`;
  const grouped = Prisma.sql`
    SELECT s.id, s.full_name AS "studentName", s.student_code AS "studentCode",
           SUM(b.balance) AS pending, ${overdue} AS overdue,
           MIN(b.due_date) FILTER (WHERE b.balance > 0) AS "oldestDue"
    FROM (${balanceSql(schoolId)}) b JOIN students s ON s.id = b.student_id
    WHERE TRUE ${filterSql(filters)}
    GROUP BY s.id
    HAVING SUM(b.balance) > 0 ${filters.overdueOnly ? Prisma.sql`AND ${overdue} > 0` : Prisma.empty}`;
  const [{ total, pending }] = await tx.$queryRaw`SELECT COUNT(*)::int AS total, COALESCE(SUM(pending), 0) AS pending FROM (${grouped}) g`;
  const limit = page ? Prisma.sql`LIMIT ${page.pageSize} OFFSET ${(page.page - 1) * page.pageSize}` : Prisma.empty;
  const items = await tx.$queryRaw`${grouped} ORDER BY pending DESC, "studentName" ${limit}`;
  return { total, totalPending: money(pending), items: items.map((r) => ({ ...r, pending: money(r.pending), overdue: money(r.overdue) })) };
}

export const outstanding = (auth, { page, pageSize, ...filters }) =>
  withTenant(auth.schoolId, async (tx) => ({ ...(await outstandingRows(tx, auth.schoolId, filters, { page, pageSize })), page, pageSize }));

export const exportOutstanding = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => (await outstandingRows(tx, auth.schoolId, filters)).items);

export const summary = (auth, filters) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const now = today();
    const [totals] = await tx.$queryRaw`
      SELECT COALESCE(SUM(amount) FILTER (WHERE status = 'OPEN'), 0) AS assigned,
             COALESCE(SUM(discount) FILTER (WHERE status = 'OPEN'), 0) AS discount,
             COALESCE(SUM(paid), 0) AS paid,
             COALESCE(SUM(balance), 0) AS pending,
             COALESCE(SUM(balance) FILTER (WHERE due_date + grace_days < ${now}::date), 0) AS overdue
      FROM (${balanceSql(schoolId)}) b WHERE TRUE ${filterSql(filters)}`;
    const byClass = await tx.$queryRaw`
      SELECT c.name AS "className", COALESCE(SUM(b.amount - b.discount) FILTER (WHERE b.status = 'OPEN'), 0) AS due,
             SUM(b.paid) AS paid, SUM(b.balance) AS pending
      FROM (${balanceSql(schoolId)}) b JOIN classes c ON c.id = b.class_id
      WHERE TRUE ${filterSql(filters)} GROUP BY c.id ORDER BY c.sort_order, c.name`;
    // Money received and money returned, each counted in the month it happened.
    const cash = Prisma.sql`
      SELECT paid_on AS day, amount, method::text AS method FROM fee_payments WHERE school_id = ${schoolId}::uuid AND status = 'SUCCEEDED'
      UNION ALL
      SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date, -amount, method::text FROM payment_refunds WHERE school_id = ${schoolId}::uuid`;
    const monthly = await tx.$queryRaw`
      SELECT to_char(day, 'YYYY-MM') AS month, SUM(amount) AS collected FROM (${cash}) t
      WHERE day >= (date_trunc('month', ${now}::date) - interval '11 months')::date GROUP BY 1 ORDER BY 1`;
    const byMethod = await tx.$queryRaw`SELECT method, SUM(amount) AS collected FROM (${cash}) t GROUP BY 1 ORDER BY 2 DESC`;
    const [period] = await tx.$queryRaw`
      SELECT COALESCE(SUM(amount) FILTER (WHERE day >= date_trunc('month', ${now}::date)), 0) AS month,
             COALESCE(SUM(amount) FILTER (WHERE day >= date_trunc('year', ${now}::date)), 0) AS year
      FROM (${cash}) t`;
    const clean = (rows, ...fields) => rows.map((r) => ({ ...r, ...Object.fromEntries(fields.map((f) => [f, money(r[f])])) }));
    return {
      totals: clean([totals], 'assigned', 'discount', 'paid', 'pending', 'overdue')[0],
      collectedThisMonth: money(period.month),
      collectedThisYear: money(period.year),
      monthly: clean(monthly, 'collected'),
      byMethod: clean(byMethod, 'collected'),
      byClass: clean(byClass, 'due', 'paid', 'pending'),
    };
  });
