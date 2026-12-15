import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { withTenant } from '../src/db/index.js';
import { api, createMember, createSchool } from './helpers.js';
import { admit, setupAcademics } from './fixtures.js';
import { testEnv } from './testEnv.js';

const make = async (path, token, body) => (await api('post', path, token).send(body).expect(201)).body;
const ledger = async (studentId, token) => (await api('get', `/fees/students/${studentId}`, token).expect(200)).body;
const pay = (studentId, token, body, key = randomUUID()) =>
  api('post', `/fees/students/${studentId}/payments`, token).set('Idempotency-Key', key).send({ method: 'CASH', ...body });

let school;
let other;
let accountant;
let teacher;
let parent;
let tuition;
let transport;
let structure;
let asha;
let ravi;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('fees'));
  other = await setupAcademics(await createSchool('fees-other'));
  const role = await make('/roles', school.token, { name: 'Accountant', permissionKeys: ['fees.collect', 'fees.reports', 'students.read'] });
  accountant = await createMember(school, [role.id]);
  teacher = await createMember(school, [school.role.teacher]);

  // One student is enrolled before the price list exists and one after.
  asha = await admit(school, 'Asha Rao', school.sectionA.id);
  tuition = await make('/fees/categories', school.token, { name: 'Tuition' });
  transport = await make('/fees/categories', school.token, { name: 'Admission' });
  structure = await make('/fees/structures', school.token, {
    academicYearId: school.year.id, classId: school.class10.id, name: 'Class 10 fees', lateFee: '50', graceDays: 5,
    items: [
      { categoryId: tuition.id, amount: '1000.10', frequency: 'QUARTERLY', firstDueDate: '2026-04-10' },
      { categoryId: transport.id, amount: '500', frequency: 'ADMISSION', firstDueDate: '2026-04-10' },
    ],
  });
});

describe('price list and charges', () => {
  it('lets only an Admin change the price list', async () => {
    await api('post', '/fees/categories', accountant.token).send({ name: 'Extra' }).expect(403);
    await api('patch', `/fees/structures/${structure.id}`, accountant.token).send({ lateFee: '0' }).expect(403);
    await api('get', `/fees/structures`, teacher.token).expect(403);
    await api('post', '/roles', school.token).send({ name: 'Price setter', permissionKeys: ['fee_structures.manage'] }).expect(403);
  });

  it('charges enrolled students once, however often it is assigned', async () => {
    const first = (await api('post', `/fees/structures/${structure.id}/assign`, school.token).send({}).expect(200)).body;
    expect(first).toEqual({ students: 1, charges: 5 }); // April, July, October, January and the admission fee
    const again = (await api('post', `/fees/structures/${structure.id}/assign`, school.token).send({}).expect(200)).body;
    expect(again.charges).toBe(0);
    expect((await ledger(asha, school.token)).totals.assigned).toBe('4500.40');
  });

  it('opens a fee account during enrolment', async () => {
    ravi = await admit(school, 'Ravi Kumar', school.sectionA.id);
    expect((await ledger(ravi, school.token)).totals.assigned).toBe('4500.40');
  });

  it('will not remove an item that students were charged for', async () => {
    await api('delete', `/fees/structures/${structure.id}/items/${structure.items[0].id}`, school.token).expect(409);
  });
});

describe('payments', () => {
  it('requires a request key and records a retried payment once', async () => {
    await api('post', `/fees/students/${asha}/payments`, accountant.token).send({ amount: '100', method: 'CASH' }).expect(422);
    const key = randomUUID();
    const first = await pay(asha, accountant.token, { amount: '600.10' }, key);
    expect(first.body.error?.message).toBeUndefined();
    expect(first.status).toBe(201);
    const again = await pay(asha, accountant.token, { amount: '600.10' }, key).expect(200);
    expect(again.body.payment.id).toBe(first.body.payment.id);
    await pay(asha, accountant.token, { amount: '1' }, key).expect(409);
    const { totals, obligations } = await ledger(asha, school.token);
    expect(totals.paid).toBe('600.10');
    expect(totals.pending).toBe('3900.30');
    // Oldest first: one charge of the two due on 10 April is settled, the next is part paid.
    expect(obligations.filter((o) => o.paid !== '0.00')).toHaveLength(2);
  });

  it('refuses more than is owed, even from two requests at once', async () => {
    await pay(asha, accountant.token, { amount: '999999' }).expect(422);
    const results = await Promise.all([pay(asha, accountant.token, { amount: '3900.30' }), pay(asha, accountant.token, { amount: '3900.30' })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
    expect((await ledger(asha, school.token)).totals.pending).toBe('0.00');
  });

  it('refunds reopen the balance and never exceed the payment', async () => {
    const payment = (await ledger(asha, school.token)).payments.find((p) => p.amount === '600.1');
    const refund = (amount, key = randomUUID(), token = school.token) =>
      api('post', `/fees/payments/${payment.id}/refunds`, token).set('Idempotency-Key', key).send({ amount, method: 'CASH', reason: 'Overpaid' });
    await refund('100', randomUUID(), accountant.token).expect(403);
    const key = randomUUID();
    await refund('100', key).expect(201);
    await refund('100', key).expect(200);
    expect((await ledger(asha, school.token)).totals.pending).toBe('100.00');
    await refund('600').expect(422);
    await api('post', `/fees/payments/${payment.id}/reverse`, school.token).send({ reason: 'x' }).expect(409);
  });

  it('a reversed payment stops counting', async () => {
    const { body } = await pay(ravi, accountant.token, { amount: '500', method: 'CHEQUE' }).expect(201);
    await api('post', `/fees/payments/${body.payment.id}/reverse`, school.token).send({ reason: 'Cheque bounced' }).expect(204);
    const after = await ledger(ravi, school.token);
    expect(after.totals.paid).toBe('0.00');
    expect(after.totals.pending).toBe('4500.40');
    await api('post', `/fees/payments/${body.payment.id}/reverse`, school.token).send({ reason: 'again' }).expect(409);
  });

  it('keeps discounts within the balance and allows them to be withdrawn', async () => {
    const charge = (await ledger(ravi, school.token)).obligations[0];
    await api('post', `/fees/obligations/${charge.id}/discounts`, school.token).send({ kind: 'SCHOLARSHIP', amount: '99999', reason: 'Merit' }).expect(422);
    const discount = await make(`/fees/obligations/${charge.id}/discounts`, school.token, { kind: 'SCHOLARSHIP', amount: '100', reason: 'Merit' });
    expect((await ledger(ravi, school.token)).totals.pending).toBe('4400.40');
    await api('delete', `/fees/discounts/${discount.id}`, school.token).expect(204);
    expect((await ledger(ravi, school.token)).totals.pending).toBe('4500.40');
  });

  it('adds one late fee per overdue charge', async () => {
    await make(`/fees/students/${ravi}/charges`, school.token, { title: 'Library fine', amount: '20', dueDate: '2026-05-01' });
    const first = (await api('post', '/fees/late-fees/run', school.token).expect(200)).body;
    expect(first.added).toBeGreaterThan(0);
    expect((await api('post', '/fees/late-fees/run', school.token).expect(200)).body.added).toBe(0);
    const charged = [await ledger(asha, school.token), await ledger(ravi, school.token)];
    expect(charged.reduce((n, l) => n + Number(l.totals.lateCharges), 0)).toBe(first.added * 50);
  });

  it('cancels only unpaid charges, and the database refuses to rewrite money', async () => {
    const paid = (await ledger(asha, school.token)).obligations.find((o) => o.paid !== '0.00');
    await api('post', `/fees/obligations/${paid.id}/cancel`, school.token).send({ reason: 'x' }).expect(409);
    await expect(withTenant(school.schoolId, (tx) => tx.feePayment.updateMany({ data: { amount: '1' } }))).rejects.toThrow();
    await expect(withTenant(school.schoolId, (tx) => tx.feePayment.deleteMany())).rejects.toThrow();
    await expect(withTenant(school.schoolId, (tx) => tx.feeAllocation.deleteMany())).rejects.toThrow();
  });
});

describe('reports and access', () => {
  it('reports figures that match the ledgers', async () => {
    const summary = (await api('get', '/fees/summary', accountant.token).expect(200)).body;
    const ledgers = [await ledger(asha, school.token), await ledger(ravi, school.token)];
    const total = (key) => ledgers.reduce((n, l) => n + Math.round(Number(l.totals[key]) * 100), 0);
    expect(Math.round(Number(summary.totals.pending) * 100)).toBe(total('pending'));
    expect(Math.round(Number(summary.totals.paid) * 100)).toBe(total('paid'));
    // 600.10 + 3900.30 received, 100 refunded, the bounced cheque ignored.
    expect(summary.collectedThisYear).toBe('4400.40');
    const owing = (await api('get', '/fees/outstanding', accountant.token).expect(200)).body;
    expect(Math.round(Number(owing.totalPending) * 100)).toBe(total('pending'));
    expect(owing.items.map((i) => i.studentName)).toContain('Ravi Kumar');
    await api('get', '/fees/outstanding/export?format=pdf', accountant.token).expect('Content-Type', /pdf/);
    await api('get', '/fees/payments/export', accountant.token).expect('Content-Type', /spreadsheet/);
  });

  it('shows parents only their own children and no school totals', async () => {
    const res = await make('/parents', school.token, { fullName: 'Asha Parent', email: 'pa@example.test', studentIds: [asha] });
    const token = res.activation.url.split('#token=')[1];
    await api('post', '/auth/set-password').send({ token, password: 'correct horse battery' }).expect(204);
    parent = (await api('post', '/auth/login').send({ schoolCode: school.code, email: 'pa@example.test', password: 'correct horse battery' })).body.accessToken;
    const mine = await ledger(asha, parent);
    await api('get', `/fees/students/${ravi}`, parent).expect(404);
    await api('get', `/fees/payments/${mine.payments[0].id}/receipt`, parent).expect(200).expect('Content-Type', /pdf/);
    const ravisPayment = (await ledger(ravi, school.token)).payments[0];
    await api('get', `/fees/payments/${ravisPayment.id}/receipt`, parent).expect(404);
    await api('get', '/fees/summary', parent).expect(403);
    await pay(asha, parent, { amount: '1' }).expect(403);
  });

  it('keeps one school out of another', async () => {
    const payment = (await ledger(asha, school.token)).payments[0];
    await api('get', `/fees/students/${asha}`, other.token).expect(404);
    await api('get', `/fees/payments/${payment.id}/receipt`, other.token).expect(404);
    await api('get', `/fees/structures/${structure.id}`, other.token).expect(404);
    await pay(asha, other.token, { amount: '1' }).expect(404);
    await api('post', '/fees/structures', other.token)
      .send({ academicYearId: other.year.id, classId: other.class10.id, name: 'x', items: [{ categoryId: tuition.id, amount: '1', frequency: 'ONCE', firstDueDate: '2026-04-01' }] })
      .expect(422);
    expect((await api('get', '/fees/summary', other.token).expect(200)).body.totals.assigned).toBe('0.00');
  });
});

describe('online payment', () => {
  const sign = (body) => createHmac('sha256', testEnv.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
  const deliver = (body, signature, eventId) =>
    request(app).post('/api/v1/webhooks/razorpay').set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signature).set('x-razorpay-event-id', eventId).send(body);

  it('records a payment only from a correctly signed webhook, and only once', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'order_test_1' })));
    const order = (await api('post', `/fees/students/${ravi}/orders`, school.token).send({ amount: '250' }).expect(201)).body;
    spy.mockRestore();
    expect(order).toMatchObject({ orderId: 'order_test_1', amountPaise: 25000 });
    const before = (await ledger(ravi, school.token)).totals.paid;

    const event = (amount) =>
      JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_1', order_id: 'order_test_1', amount, notes: { school_id: school.schoolId } } } },
      });
    const body = event(25000);
    await deliver(body, 'forged', 'evt_1').expect(401);
    await deliver(event(100), sign(body), 'evt_1').expect(401);
    expect((await ledger(ravi, school.token)).totals.paid).toBe(before);

    expect((await deliver(body, sign(body), 'evt_1').expect(200)).body).toEqual({ recorded: true });
    expect((await deliver(body, sign(body), 'evt_1').expect(200)).body).toEqual({ duplicate: true });
    expect((await deliver(body, sign(body), 'evt_2').expect(200)).body.duplicate ?? true).toBe(true);
    expect(Number((await ledger(ravi, school.token)).totals.paid)).toBe(Number(before) + 250);
  });
});

describe('payroll', () => {
  let employee;
  let member;
  let slip;

  beforeAll(async () => {
    employee = await make('/teachers', school.token, { fullName: 'Meena Iyer', email: 'meena.pay@example.test', createAccount: true });
    const token = employee.activation.url.split('#token=')[1];
    await api('post', '/auth/set-password').send({ token, password: 'correct horse battery' }).expect(204);
    member = (await api('post', '/auth/login').send({ schoolCode: school.code, email: 'meena.pay@example.test', password: 'correct horse battery' })).body.accessToken;
  });

  it('calculates a draft from the salary structure', async () => {
    const id = employee.teacher?.id ?? employee.id;
    await api('put', `/payroll/structures/teacher/${id}`, accountant.token).send({ basic: '1' }).expect(403);
    await api('put', `/payroll/structures/teacher/${id}`, school.token)
      .send({ basic: '30000', components: [{ name: 'HRA', kind: 'ALLOWANCE', amount: '5000.50' }, { name: 'PF', kind: 'DEDUCTION', amount: '1800' }] })
      .expect(200);
    expect((await api('post', '/payroll/slips/generate', school.token).send({ month: '2026-11' }).expect(200)).body.created).toBe(1);
    expect((await api('post', '/payroll/slips/generate', school.token).send({ month: '2026-11' }).expect(200)).body.created).toBe(0);
    slip = (await api('get', '/payroll/slips?month=2026-11', school.token).expect(200)).body.items[0];
    expect(slip.net).toBe('33200.5');
    const changed = (await api('patch', `/payroll/slips/${slip.id}`, school.token).send({ bonus: '1000', adjustment: '-200.50' }).expect(200)).body;
    expect(changed.net).toBe('34000');
  });

  it('hides drafts from the employee and locks approved slips', async () => {
    expect((await api('get', '/payroll/slips/mine', member).expect(200)).body.items).toHaveLength(0);
    await api('get', `/payroll/slips/${slip.id}/pdf`, member).expect(404);
    await api('post', `/payroll/slips/${slip.id}/payment`, school.token).send({ method: 'CASH' }).expect(409);
    await api('post', '/payroll/slips/approve', school.token).send({ ids: [slip.id] }).expect(200);
    await api('patch', `/payroll/slips/${slip.id}`, school.token).send({ bonus: '1' }).expect(409);
    await api('delete', `/payroll/slips/${slip.id}`, school.token).expect(409);
    await expect(withTenant(school.schoolId, (tx) => tx.salarySlip.update({ where: { id: slip.id }, data: { net: '1' } }))).rejects.toThrow();
    await api('get', `/payroll/slips/${slip.id}/pdf`, member).expect(200).expect('Content-Type', /pdf/);
  });

  it('pays once, and only the owner or payroll can read it', async () => {
    const paid = await Promise.all([1, 2].map(() => api('post', `/payroll/slips/${slip.id}/payment`, school.token).send({ method: 'BANK_TRANSFER' })));
    expect(paid.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await api('get', '/payroll/slips/mine', member).expect(200)).body.items).toHaveLength(1);
    await api('get', `/payroll/slips/${slip.id}/pdf`, teacher.token).expect(404);
    await api('get', `/payroll/slips/${slip.id}/pdf`, other.token).expect(404);
    await api('get', `/payroll/slips/${slip.id}/pdf`, parent).expect(403);
    await api('get', '/payroll/slips', member).expect(403);
  });
});
