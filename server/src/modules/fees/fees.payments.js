import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { amountText, notifyStudents } from '../notifications/notify.js';
import { today } from '../../utils/dates.js';
import { fromPaise, rupees, toPaise } from '../../utils/money.js';
import { formatNumber, nextNumber } from '../../utils/sequence.js';
import { record } from '../audit/audit.service.js';
import { lockAccount } from './fees.charges.js';
import { obligationsOf } from './fees.ledger.js';

function allocate(open, total, requested) {
  if (requested?.length) {
    const balances = new Map(open.map((o) => [o.id, toPaise(o.balance)]));
    let sum = 0;
    const rows = requested.map(({ obligationId, amount }) => {
      const paise = toPaise(amount);
      if (!balances.has(obligationId)) throw badRequest('One of the chosen charges has nothing left to pay');
      if (paise > balances.get(obligationId)) throw badRequest('An amount is more than the balance of its charge');
      balances.delete(obligationId);
      sum += paise;
      return { obligationId, paise };
    });
    if (sum !== total) throw badRequest('The split across charges must add up to the amount paid');
    return { rows, left: 0 };
  }
  // Oldest due first.
  let left = total;
  const rows = [];
  for (const o of open) {
    if (!left) break;
    const paise = Math.min(left, toPaise(o.balance));
    rows.push({ obligationId: o.id, paise });
    left -= paise;
  }
  return { rows, left };
}

// allowExcess is for gateway money that has already left the payer and must be recorded in full.
export async function recordPayment(tx, actor, studentId, data) {
  const { schoolId } = actor;
  const account = await lockAccount(tx, schoolId, studentId);
  const total = toPaise(data.amount);

  const earlier = await tx.feePayment.findUnique({ where: { schoolId_idempotencyKey: { schoolId, idempotencyKey: data.idempotencyKey } } });
  if (earlier) {
    if (earlier.studentId !== studentId || toPaise(earlier.amount) !== total) {
      throw conflict('This request key was already used for a different payment');
    }
    return { payment: earlier, replayed: true };
  }

  const paidOn = data.paidOn ?? today();
  if (paidOn > today()) throw badRequest('The payment date cannot be in the future');

  const open = (await obligationsOf(tx, schoolId, studentId)).filter((o) => toPaise(o.balance) > 0);
  const { rows, left } = allocate(open, total, data.allocations);
  if (left > 0 && !data.allowExcess) {
    throw badRequest(`The amount is more than the outstanding balance of ${rupees(fromPaise(total - left))}`);
  }

  const year = paidOn.getUTCFullYear();
  const payment = await tx.feePayment.create({
    data: {
      schoolId,
      accountId: account.id,
      studentId,
      receiptNo: formatNumber(`RCPT-${year}`, await nextNumber(tx, schoolId, `receipt-${year}`), 5),
      amount: fromPaise(total),
      method: data.method,
      reference: data.reference,
      paidOn,
      idempotencyKey: data.idempotencyKey,
      gatewayPaymentId: data.gatewayPaymentId,
      recordedBy: actor.userId,
    },
  });
  await tx.feeAllocation.createMany({
    data: rows.map((r) => ({ schoolId, paymentId: payment.id, obligationId: r.obligationId, amount: fromPaise(r.paise) })),
  });
  await record(tx, actor, {
    action: 'fee.payment_recorded', entityType: 'fee_payment', entityId: payment.id,
    metadata: { receiptNo: payment.receiptNo, amount: fromPaise(total), method: data.method, ...(left > 0 && { unallocated: fromPaise(left) }) },
  });
  await notifyStudents(tx, schoolId, 'payment_receipt', [studentId], { amount: amountText(fromPaise(total)), receiptNo: payment.receiptNo }, { dedupe: payment.id });
  return { payment, replayed: false };
}

async function lockedPayment(tx, schoolId, id) {
  const found = await tx.feePayment.findUnique({ where: { schoolId_id: { schoolId, id } } });
  if (!found) throw notFound('Payment');
  await lockAccount(tx, schoolId, found.studentId);
  return tx.feePayment.findUnique({ where: { id }, include: { refunds: true, allocations: { include: { obligation: true } } } });
}

export async function refundPayment(tx, auth, id, data) {
  const { schoolId } = auth;
  const payment = await lockedPayment(tx, schoolId, id);
  const amount = toPaise(data.amount);
  const earlier = payment.refunds.find((r) => r.idempotencyKey === data.idempotencyKey);
  if (earlier) {
    if (toPaise(earlier.amount) !== amount) throw conflict('This request key was already used for a different refund');
    return { refund: earlier, replayed: true };
  }
  if (payment.status === 'REVERSED') throw conflict('A reversed payment cannot be refunded');

  const refunded = payment.refunds.reduce((n, r) => n + toPaise(r.amount), 0);
  if (amount > toPaise(payment.amount) - refunded) throw badRequest('That is more than remains of this payment');

  const refund = await tx.paymentRefund.create({
    data: {
      schoolId, paymentId: id, amount: fromPaise(amount), method: data.method, reason: data.reason,
      idempotencyKey: data.idempotencyKey, createdBy: auth.userId,
    },
  });

  const net = new Map();
  for (const a of payment.allocations) {
    const entry = net.get(a.obligationId) ?? { paise: 0, due: a.obligation.dueDate };
    entry.paise += toPaise(a.amount);
    net.set(a.obligationId, entry);
  }
  const allocated = [...net.values()].reduce((n, e) => n + e.paise, 0);
  // Money that was never applied to a charge goes back first, then the latest charges reopen.
  let left = amount - Math.min(amount, toPaise(payment.amount) - refunded - allocated);
  const rows = [];
  for (const [obligationId, entry] of [...net].sort((a, b) => b[1].due - a[1].due)) {
    if (!left) break;
    const paise = Math.min(left, entry.paise);
    if (!paise) continue;
    rows.push({ schoolId, paymentId: id, obligationId, refundId: refund.id, amount: fromPaise(-paise) });
    left -= paise;
  }
  await tx.feeAllocation.createMany({ data: rows });
  await record(tx, auth, {
    action: 'fee.payment_refunded', entityType: 'fee_payment', entityId: id,
    metadata: { amount: fromPaise(amount), reason: data.reason },
  });
  return { refund, replayed: false };
}

export async function reversePayment(tx, auth, id, { reason }) {
  const payment = await lockedPayment(tx, auth.schoolId, id);
  if (payment.status === 'REVERSED') throw conflict('This payment is already reversed');
  if (payment.refunds.length) throw conflict('A payment with refunds cannot be reversed');
  if (payment.method === 'ONLINE') throw conflict('Online payments are returned with a refund, not reversed');
  await tx.feePayment.update({ where: { id }, data: { status: 'REVERSED', reversedAt: new Date(), reversalReason: reason } });
  await record(tx, auth, { action: 'fee.payment_reversed', entityType: 'fee_payment', entityId: id, metadata: { reason } });
}
