// Turns the price list into what each student owes. Safe to run repeatedly:
// a student can hold only one charge for a given item and period.
import { addDays, addMonths, isoDate, today } from '../../utils/dates.js';
import { fromPaise, toPaise } from '../../utils/money.js';
import { obligationsOf } from './fees.ledger.js';

const STEP = { MONTHLY: 1, QUARTERLY: 3 };

export async function ensureAccount(tx, schoolId, studentId) {
  return tx.studentFeeAccount.upsert({
    where: { schoolId_studentId: { schoolId, studentId } },
    create: { schoolId, studentId },
    update: {},
  });
}

// Every change to a student's money first takes this lock, so two requests cannot both spend one balance.
export async function lockAccount(tx, schoolId, studentId) {
  const account = await ensureAccount(tx, schoolId, studentId);
  await tx.$queryRaw`SELECT id FROM student_fee_accounts WHERE id = ${account.id}::uuid FOR UPDATE`;
  return account;
}

function periods(item, year, joinedOn) {
  const step = STEP[item.frequency];
  if (!step) return [{ key: 'once', label: '', dueDate: item.firstDueDate }];
  const joinedMonth = isoDate(joinedOn).slice(0, 7);
  const list = [];
  for (let i = 0; ; i += 1) {
    const dueDate = addMonths(item.firstDueDate, i * step);
    if (dueDate > year.endDate) break;
    const key = isoDate(dueDate).slice(0, 7);
    // Months before the student joined are not charged.
    if (key >= joinedMonth) {
      list.push({ key, label: dueDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }), dueDate });
    }
  }
  return list;
}

export async function chargeStudent(tx, schoolId, { studentId, structure, isNewAdmission = false }) {
  const account = await ensureAccount(tx, schoolId, studentId);
  const student = await tx.student.findUnique({ where: { id: studentId }, select: { admissionDate: true } });
  const year = await tx.academicYear.findUnique({ where: { id: structure.academicYearId } });
  const items = await tx.feeStructureItem.findMany({ where: { schoolId, structureId: structure.id }, include: { category: true } });
  const joinedThisYear = student.admissionDate >= year.startDate && student.admissionDate <= year.endDate;
  const rows = items
    // The admission fee belongs to the year a student first joins.
    .filter((item) => item.frequency !== 'ADMISSION' || isNewAdmission || joinedThisYear)
    .flatMap((item) =>
      periods(item, year, student.admissionDate).map((p) => ({
        schoolId,
        accountId: account.id,
        studentId,
        academicYearId: structure.academicYearId,
        classId: structure.classId,
        categoryId: item.categoryId,
        structureItemId: item.id,
        periodKey: `${item.id}:${p.key}`,
        title: [item.category.name, p.label].filter(Boolean).join(', '),
        amount: item.amount,
        dueDate: p.dueDate,
        lateFee: structure.lateFee,
        graceDays: structure.graceDays,
      })),
    );
  const { count } = await tx.feeObligation.createMany({ data: rows, skipDuplicates: true });
  return count;
}

export async function chargeOnEnrolment(tx, schoolId, { studentId, academicYearId, classId, isNewAdmission }) {
  await ensureAccount(tx, schoolId, studentId);
  const structures = await tx.feeStructure.findMany({ where: { schoolId, academicYearId, classId, status: 'ACTIVE' } });
  for (const structure of structures) await chargeStudent(tx, schoolId, { studentId, structure, isNewAdmission });
}

// One penalty per overdue charge, however often this runs. Penalties are never penalised.
export async function applyLateFees(tx, schoolId, now = today()) {
  const due = await tx.feeObligation.findMany({ where: { schoolId, status: 'OPEN', lateFee: { gt: 0 }, dueDate: { lt: now } } });
  const overdue = due.filter((o) => addDays(o.dueDate, o.graceDays) < now);
  const byStudent = Map.groupBy(overdue, (o) => o.studentId);
  let added = 0;
  for (const [studentId, list] of byStudent) {
    const balances = new Map((await obligationsOf(tx, schoolId, studentId)).map((o) => [o.id, toPaise(o.balance)]));
    const rows = list
      .filter((o) => balances.get(o.id) > 0)
      .map((o) => ({
        schoolId,
        accountId: o.accountId,
        studentId,
        academicYearId: o.academicYearId,
        classId: o.classId,
        categoryId: o.categoryId,
        periodKey: `late:${o.id}`,
        title: `Late fee for ${o.title}`.slice(0, 160),
        amount: fromPaise(toPaise(o.lateFee)),
        dueDate: now,
      }));
    added += (await tx.feeObligation.createMany({ data: rows, skipDuplicates: true })).count;
  }
  return added;
}
