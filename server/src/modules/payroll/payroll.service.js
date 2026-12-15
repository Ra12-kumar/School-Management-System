import { withTenant } from '../../db/index.js';
import { today } from '../../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { drawTable, pdfBuffer } from '../../utils/export.js';
import { fromPaise, rupees, toPaise } from '../../utils/money.js';
import { record } from '../audit/audit.service.js';
import { notifyUsers } from '../notifications/notify.js';

export const MANAGE = 'payroll.manage';
export const OWN = 'payslips.read_own';

const EMPLOYEE = {
  teacher: { model: 'teacher', column: 'teacherId' },
  staff: { model: 'workingStaff', column: 'staffId' },
};
const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });
const person = { select: { fullName: true, employeeId: true } };
const include = { teacher: person, staff: person, payment: true };

const present = ({ teacher, staff, ...slip }) => ({
  ...slip,
  employeeName: (teacher ?? staff).fullName,
  employeeNo: (teacher ?? staff).employeeId,
  employeeType: teacher ? 'teacher' : 'staff',
});

export function computeSlip({ basic, lines, bonus = 0, adjustment = 0 }) {
  const sum = (kind) => lines.filter((l) => l.kind === kind).reduce((n, l) => n + toPaise(l.amount), 0);
  const allowances = sum('ALLOWANCE');
  const deductions = sum('DEDUCTION');
  const net = toPaise(basic) + allowances - deductions + toPaise(bonus) + toPaise(adjustment);
  if (net < 0) throw badRequest('Deductions are larger than the salary');
  return { basic: fromPaise(toPaise(basic)), allowances: fromPaise(allowances), deductions: fromPaise(deductions), net: fromPaise(net) };
}

/* Salary structures */

export const listStructures = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const select = { id: true, fullName: true, employeeId: true, salaryStructure: { include: { components: true } } };
    const where = { schoolId, status: { not: 'LEFT' } };
    const teachers = await tx.teacher.findMany({ where, select, orderBy: { fullName: 'asc' } });
    const staff = await tx.workingStaff.findMany({ where, select, orderBy: { fullName: 'asc' } });
    const shape = (employeeType) => ({ salaryStructure, ...e }) => ({ ...e, employeeType, structure: salaryStructure });
    return { items: [...teachers.map(shape('teacher')), ...staff.map(shape('staff'))] };
  });

export const saveStructure = (auth, type, employeeId, { basic, components }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const { model, column } = EMPLOYEE[type];
    if (!(await tx[model].findUnique(key(schoolId, employeeId)))) throw notFound('Employee');
    computeSlip({ basic, lines: components });
    const previous = await tx.salaryStructure.findFirst({ where: { schoolId, [column]: employeeId }, include: { components: true } });
    const saved = previous
      ? await tx.salaryStructure.update({ where: { id: previous.id }, data: { basic } })
      : await tx.salaryStructure.create({ data: { schoolId, [column]: employeeId, basic } });
    await tx.salaryComponent.deleteMany({ where: { schoolId, structureId: saved.id } });
    await tx.salaryComponent.createMany({ data: components.map((c) => ({ ...c, schoolId, structureId: saved.id })) });
    await record(tx, auth, {
      action: 'payroll.structure_saved', entityType: type, entityId: employeeId,
      metadata: {
        basic,
        components,
        previous: previous && { basic: String(previous.basic), components: previous.components.map((c) => ({ name: c.name, kind: c.kind, amount: String(c.amount) })) },
      },
    });
    return tx.salaryStructure.findUnique({ where: { id: saved.id }, include: { components: true } });
  });

/* Slips */

// Creates a draft for every employee who has a structure and no slip for the month yet.
export async function generateDrafts(tx, schoolId, month) {
  const structures = await tx.salaryStructure.findMany({
    where: { schoolId, OR: [{ teacher: { status: { not: 'LEFT' } } }, { staff: { status: { not: 'LEFT' } } }] },
    include: { components: true },
  });
  const rows = structures.map((s) => {
    const lines = s.components.map((c) => ({ name: c.name, kind: c.kind, amount: fromPaise(toPaise(c.amount)) }));
    return { schoolId, teacherId: s.teacherId, staffId: s.staffId, month, lines, ...computeSlip({ basic: s.basic, lines }) };
  });
  return (await tx.salarySlip.createMany({ data: rows, skipDuplicates: true })).count;
}

export const generate = (auth, { month }) =>
  withTenant(auth.schoolId, async (tx) => {
    const created = await generateDrafts(tx, auth.schoolId, month);
    await record(tx, auth, { action: 'payroll.generated', entityType: 'school', entityId: auth.schoolId, metadata: { month, created } });
    return { created };
  });

export const listSlips = (auth, { month, status, page, pageSize }) =>
  withTenant(auth.schoolId, async (tx) => {
    const where = { schoolId: auth.schoolId, ...(month && { month }), ...(status && { status }) };
    const rows = await tx.salarySlip.findMany({
      where, include, orderBy: [{ month: 'desc' }, { createdAt: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
    });
    const sum = await tx.salarySlip.aggregate({ where, _sum: { net: true }, _count: true });
    return { items: rows.map(present), total: sum._count, totalNet: fromPaise(toPaise(sum._sum.net)), page, pageSize };
  });

// The signed in employee sees only their own, and only once approved.
export const mySlips = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const rows = await tx.salarySlip.findMany({
      where: {
        schoolId: auth.schoolId,
        status: { not: 'DRAFT' },
        OR: [{ teacher: { userId: auth.userId } }, { staff: { userId: auth.userId } }],
      },
      include,
      orderBy: { month: 'desc' },
    });
    return { items: rows.map(present) };
  });

async function findSlip(tx, schoolId, id) {
  const slip = await tx.salarySlip.findUnique({
    ...key(schoolId, id),
    include: { ...include, teacher: { select: { ...person.select, userId: true } }, staff: { select: { ...person.select, userId: true } } },
  });
  if (!slip) throw notFound('Salary slip');
  return slip;
}

function requireDraft(slip) {
  if (slip.status !== 'DRAFT') throw conflict('Approved salary slips cannot be changed');
}

export const updateSlip = (auth, id, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const slip = await findSlip(tx, auth.schoolId, id);
    requireDraft(slip);
    const bonus = data.bonus ?? slip.bonus;
    const adjustment = data.adjustment ?? slip.adjustment;
    const { count } = await tx.salarySlip.updateMany({
      where: { id, status: 'DRAFT' },
      data: { bonus, adjustment, note: data.note, ...computeSlip({ basic: slip.basic, lines: slip.lines, bonus, adjustment }) },
    });
    if (!count) throw conflict('This slip was approved while you were editing it');
    await record(tx, auth, { action: 'payroll.slip_updated', entityType: 'salary_slip', entityId: id, metadata: data });
    return present(await findSlip(tx, auth.schoolId, id));
  });

export const removeSlip = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    requireDraft(await findSlip(tx, auth.schoolId, id));
    await tx.salarySlip.delete({ where: { id } });
    await record(tx, auth, { action: 'payroll.slip_deleted', entityType: 'salary_slip', entityId: id });
  });

export const approve = (auth, { ids }) =>
  withTenant(auth.schoolId, async (tx) => {
    const drafts = await tx.salarySlip.findMany({
      where: { schoolId: auth.schoolId, id: { in: ids }, status: 'DRAFT' },
      include: { teacher: { select: { userId: true } }, staff: { select: { userId: true } } },
    });
    const { count } = await tx.salarySlip.updateMany({
      where: { schoolId: auth.schoolId, id: { in: ids }, status: 'DRAFT' },
      data: { status: 'APPROVED', approvedBy: auth.userId, approvedAt: new Date() },
    });
    for (const slip of drafts) {
      const userId = slip.teacher?.userId ?? slip.staff?.userId;
      if (userId) await notifyUsers(tx, auth.schoolId, 'salary_slip', [userId], { month: slip.month }, { dedupe: slip.id });
    }
    await record(tx, auth, { action: 'payroll.approved', entityType: 'school', entityId: auth.schoolId, metadata: { count, ids } });
    return { approved: count };
  });

export const pay = (auth, id, { method, reference, paidOn }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const slip = await findSlip(tx, schoolId, id);
    const date = paidOn ?? today();
    if (date > today()) throw badRequest('The payment date cannot be in the future');
    // Moving the status is the claim: only one request can pay a slip.
    const { count } = await tx.salarySlip.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'PAID' } });
    if (!count) throw conflict('Only an approved, unpaid slip can be paid');
    if (toPaise(slip.net) > 0) {
      await tx.salaryPayment.create({
        data: { schoolId, slipId: id, amount: slip.net, method, reference, paidOn: date, createdBy: auth.userId },
      });
    }
    await record(tx, auth, { action: 'payroll.paid', entityType: 'salary_slip', entityId: id, metadata: { amount: String(slip.net), method } });
    return present(await findSlip(tx, schoolId, id));
  });

export async function slipPdf(auth, id) {
  const { slip, school } = await withTenant(auth.schoolId, async (tx) => {
    const found = await findSlip(tx, auth.schoolId, id);
    if (!auth.permissions.has(MANAGE)) {
      if (!auth.permissions.has(OWN)) throw forbidden();
      const owner = (found.teacher ?? found.staff).userId;
      // Another person's slip, or an unapproved one, looks the same as none.
      if (owner !== auth.userId || found.status === 'DRAFT') throw notFound('Salary slip');
    }
    return { slip: found, school: await tx.school.findUnique({ where: { id: auth.schoolId } }) };
  });
  const employee = slip.teacher ?? slip.staff;
  const rows = [
    { name: 'Basic salary', amount: rupees(slip.basic) },
    ...slip.lines.map((l) => ({ name: l.name, amount: `${l.kind === 'DEDUCTION' ? 'less ' : ''}${rupees(l.amount)}` })),
    ...(toPaise(slip.bonus) ? [{ name: 'Bonus', amount: rupees(slip.bonus) }] : []),
    ...(toPaise(slip.adjustment) ? [{ name: 'Adjustment', amount: rupees(slip.adjustment) }] : []),
  ];
  const body = await pdfBuffer((doc) => {
    doc.font('Helvetica-Bold').fontSize(16).text(school.name);
    doc.moveDown(0.5).fontSize(13).text(`Salary slip for ${slip.month}`);
    if (slip.status === 'DRAFT') doc.text('DRAFT, not approved');
    doc.moveDown(0.5).font('Helvetica').fontSize(10).text(`${employee.fullName} (${employee.employeeId})`);
    if (slip.payment) doc.text(`Paid on ${slip.payment.paidOn.toISOString().slice(0, 10)} by ${slip.payment.method.replace('_', ' ')}`);
    doc.moveDown();
    drawTable(doc, [{ header: 'Component', width: 40, value: (r) => r.name }, { header: 'Amount', width: 20, value: (r) => r.amount }], rows);
    doc.moveDown().font('Helvetica-Bold').text(`Net salary: ${rupees(slip.net)}`);
    if (slip.note) doc.font('Helvetica').text(slip.note);
  });
  return { body, mimeType: 'application/pdf', fileName: `salary-${slip.month}-${employee.employeeId}.pdf` };
}
