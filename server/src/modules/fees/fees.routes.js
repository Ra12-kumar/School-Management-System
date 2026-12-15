import express, { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { sendFile } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { sha256 } from '../../utils/crypto.js';
import { sendReport } from '../../utils/export.js';
import { uuidParam } from '../../utils/validation.js';
import { crudRouter } from '../common/crud.js';
import { patch } from '../common/schemas.js';
import * as gateway from './fees.gateway.js';
import { COLLECT, FINANCE, MANAGE, REPORTS } from './fees.permissions.js';
import * as service from './fees.service.js';
import * as v from './fees.validation.js';

const studentParam = z.object({ studentId: z.uuid() });
const itemParams = z.object({ id: z.uuid(), itemId: z.uuid() });
const finance = requireAnyPermission(...FINANCE);
const manage = requirePermission(MANAGE);
const collect = requirePermission(COLLECT);
const viewMoney = requireAnyPermission(COLLECT, REPORTS);
// Students and parents reach their own records; the service decides which.
const ownOrFinance = requireAnyPermission(...FINANCE, 'self.read', 'children.read');

// Every money write carries a key, so a retry or a double click cannot happen twice.
const withKey = (req) => ({ ...req.valid.body, idempotencyKey: v.idempotencyKey.parse(req.get('idempotency-key') ?? '') });

export const feeRoutes = Router();

feeRoutes.use('/categories', crudRouter({
  model: 'feeCategory', entity: 'fee_category', label: 'Fee category', read: FINANCE, manage: MANAGE,
  create: v.category, update: patch(v.category), search: ['name'], orderBy: { name: 'asc' },
}));

feeRoutes.get('/structures', finance, validate({ query: v.structureQuery }), async (req, res) => {
  res.json(await service.listStructures(req.auth, req.valid.query));
});
feeRoutes.post('/structures', manage, validate({ body: v.structure }), async (req, res) => {
  res.status(201).json(await service.createStructure(req.auth, req.valid.body));
});
feeRoutes.get('/structures/:id', finance, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.getStructure(req.auth, req.valid.params.id));
});
feeRoutes.patch('/structures/:id', manage, validate({ params: uuidParam, body: v.structureUpdate }), async (req, res) => {
  res.json(await service.updateStructure(req.auth, req.valid.params.id, req.valid.body));
});
feeRoutes.post('/structures/:id/items', manage, validate({ params: uuidParam, body: v.structureItem }), async (req, res) => {
  res.status(201).json(await service.addItem(req.auth, req.valid.params.id, req.valid.body));
});
feeRoutes.delete('/structures/:id/items/:itemId', manage, validate({ params: itemParams }), async (req, res) => {
  await service.removeItem(req.auth, req.valid.params.id, req.valid.params.itemId);
  res.status(204).end();
});
feeRoutes.post('/structures/:id/assign', manage, validate({ params: uuidParam, body: v.assign }), async (req, res) => {
  res.json(await service.assign(req.auth, req.valid.params.id, req.valid.body));
});

feeRoutes.get('/students/:studentId', ownOrFinance, validate({ params: studentParam }), async (req, res) => {
  res.json(await service.ledger(req.auth, req.valid.params.studentId));
});
feeRoutes.post('/students/:studentId/payments', collect, rateLimit('money', (req) => req.auth.userId), validate({ params: studentParam, body: v.payment }), async (req, res) => {
  const result = await service.pay(req.auth, req.valid.params.studentId, withKey(req));
  res.status(result.replayed ? 200 : 201).json(result);
});
feeRoutes.post('/students/:studentId/charges', manage, validate({ params: studentParam, body: v.charge }), async (req, res) => {
  res.status(201).json(await service.addCharge(req.auth, req.valid.params.studentId, req.valid.body));
});
feeRoutes.post('/students/:studentId/orders', ownOrFinance, rateLimit('money', (req) => req.auth.userId), validate({ params: studentParam, body: v.order }), async (req, res) => {
  res.status(201).json(await service.createOrder(req.auth, req.valid.params.studentId, req.valid.body));
});

feeRoutes.post('/obligations/:id/discounts', manage, validate({ params: uuidParam, body: v.discount }), async (req, res) => {
  res.status(201).json(await service.addDiscount(req.auth, req.valid.params.id, req.valid.body));
});
feeRoutes.post('/obligations/:id/cancel', manage, validate({ params: uuidParam, body: v.reason }), async (req, res) => {
  await service.cancelCharge(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
});
feeRoutes.delete('/discounts/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.revokeDiscount(req.auth, req.valid.params.id);
  res.status(204).end();
});
feeRoutes.post('/late-fees/run', manage, async (req, res) => {
  res.json(await service.runLateFees(req.auth));
});

const paymentColumns = [
  { header: 'Receipt', width: 16, value: (r) => r.receiptNo },
  { header: 'Date', width: 12, value: (r) => r.paidOn.toISOString().slice(0, 10) },
  { header: 'Student', width: 24, value: (r) => r.studentName },
  { header: 'Student ID', width: 14, value: (r) => r.studentCode },
  { header: 'Method', width: 14, value: (r) => r.method },
  { header: 'Amount', width: 12, value: (r) => String(r.amount) },
  { header: 'Refunded', width: 12, value: (r) => r.refunded },
  { header: 'Status', width: 12, value: (r) => r.status },
];
const outstandingColumns = [
  { header: 'Student', width: 28, value: (r) => r.studentName },
  { header: 'Student ID', width: 16, value: (r) => r.studentCode },
  { header: 'Pending', width: 14, value: (r) => r.pending },
  { header: 'Overdue', width: 14, value: (r) => r.overdue },
  { header: 'Oldest due', width: 14, value: (r) => r.oldestDue?.toISOString().slice(0, 10) ?? '' },
];

feeRoutes.get('/payments', viewMoney, validate({ query: v.paymentQuery }), async (req, res) => {
  res.json(await service.listPayments(req.auth, req.valid.query));
});
feeRoutes.get('/payments/export', viewMoney, validate({ query: v.paymentExport }), async (req, res) => {
  const { format, ...filters } = req.valid.query;
  await sendReport(res, format, { title: 'Fee payments', columns: paymentColumns, rows: await service.exportPayments(req.auth, filters) });
});
feeRoutes.get('/payments/:id/receipt', ownOrFinance, validate({ params: uuidParam }), async (req, res) => {
  sendFile(res, await service.receipt(req.auth, req.valid.params.id));
});
feeRoutes.post('/payments/:id/refunds', manage, rateLimit('money', (req) => req.auth.userId), validate({ params: uuidParam, body: v.refund }), async (req, res) => {
  const result = await service.refund(req.auth, req.valid.params.id, withKey(req));
  res.status(result.replayed ? 200 : 201).json({ replayed: result.replayed });
});
feeRoutes.post('/payments/:id/reverse', manage, validate({ params: uuidParam, body: v.reason }), async (req, res) => {
  await service.reverse(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
});
feeRoutes.post('/payments/:id/reconcile', collect, validate({ params: uuidParam, body: v.reconcile }), async (req, res) => {
  await service.reconcile(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
});

feeRoutes.get('/outstanding', requirePermission(REPORTS), validate({ query: v.outstandingQuery }), async (req, res) => {
  res.json(await service.outstanding(req.auth, req.valid.query));
});
feeRoutes.get('/outstanding/export', requirePermission(REPORTS), validate({ query: v.outstandingExport }), async (req, res) => {
  const { format, ...filters } = req.valid.query;
  await sendReport(res, format, { title: 'Outstanding fees', columns: outstandingColumns, rows: await service.exportOutstanding(req.auth, filters) });
});
feeRoutes.get('/summary', requirePermission(REPORTS), validate({ query: v.summaryQuery }), async (req, res) => {
  res.json(await service.summary(req.auth, req.valid.query));
});

// Called by the payment provider, not by a signed in user. The signature is the authentication.
export const webhookRoutes = Router();
webhookRoutes.post('/razorpay', express.raw({ type: () => true, limit: '200kb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !gateway.verifySignature(req.body, req.get('x-razorpay-signature'))) {
    return res.status(401).json({ error: { code: 'BAD_SIGNATURE', message: 'Signature check failed' } });
  }
  let event;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Not JSON' } });
  }
  const entity = event.payload?.payment?.entity;
  const schoolId = z.uuid().safeParse(entity?.notes?.school_id);
  if (event.event !== 'payment.captured' || !schoolId.success || !entity.order_id || !entity.id) return res.json({ ignored: true });
  res.json(
    await service.capturePayment({
      schoolId: schoolId.data,
      eventId: String(req.get('x-razorpay-event-id') ?? sha256(req.body)).slice(0, 80),
      type: event.event,
      orderId: entity.order_id,
      paymentId: entity.id,
      amountPaise: entity.amount,
    }),
  );
});
