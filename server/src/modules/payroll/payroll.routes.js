import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { sendFile } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { pagination, uuidParam } from '../../utils/validation.js';
import { date, ids, money, optional, text } from '../common/schemas.js';
import * as service from './payroll.service.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Enter a month as YYYY-MM');
const signed = z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^-?\d{1,9}(\.\d{1,2})?$/, 'Enter an amount'));
const structureParams = z.object({ type: z.enum(['teacher', 'staff']), employeeId: z.uuid() });
const structure = z.object({
  basic: money,
  components: z
    .array(z.object({ name: text(80), kind: z.enum(['ALLOWANCE', 'DEDUCTION']), amount: money.refine((v) => Number(v) > 0, 'Enter an amount above zero') }))
    .max(30)
    .default([]),
});
const slipUpdate = z.object({ bonus: money.optional(), adjustment: signed.optional(), note: optional(text(300)) });
const listQuery = z.object({ ...pagination, pageSize: z.coerce.number().int().min(1).max(200).default(100), month: month.optional(), status: z.enum(['DRAFT', 'APPROVED', 'PAID']).optional() });
const payment = z.object({ method: z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER', 'UPI']), reference: optional(text(120)), paidOn: date.optional() });

const manage = requirePermission(service.MANAGE);
const ownOrManage = requireAnyPermission(service.MANAGE, service.OWN);

export const payrollRoutes = Router();

payrollRoutes.get('/structures', manage, async (req, res) => {
  res.json(await service.listStructures(req.auth));
});
payrollRoutes.put('/structures/:type/:employeeId', manage, validate({ params: structureParams, body: structure }), async (req, res) => {
  const { type, employeeId } = req.valid.params;
  res.json(await service.saveStructure(req.auth, type, employeeId, req.valid.body));
});
payrollRoutes.get('/slips', manage, validate({ query: listQuery }), async (req, res) => {
  res.json(await service.listSlips(req.auth, req.valid.query));
});
payrollRoutes.get('/slips/mine', requirePermission(service.OWN), async (req, res) => {
  res.json(await service.mySlips(req.auth));
});
payrollRoutes.post('/slips/generate', manage, validate({ body: z.object({ month }) }), async (req, res) => {
  res.json(await service.generate(req.auth, req.valid.body));
});
payrollRoutes.post('/slips/approve', manage, validate({ body: z.object({ ids: ids() }) }), async (req, res) => {
  res.json(await service.approve(req.auth, req.valid.body));
});
payrollRoutes.patch('/slips/:id', manage, validate({ params: uuidParam, body: slipUpdate }), async (req, res) => {
  res.json(await service.updateSlip(req.auth, req.valid.params.id, req.valid.body));
});
payrollRoutes.delete('/slips/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.removeSlip(req.auth, req.valid.params.id);
  res.status(204).end();
});
payrollRoutes.post('/slips/:id/payment', manage, validate({ params: uuidParam, body: payment }), async (req, res) => {
  res.status(201).json(await service.pay(req.auth, req.valid.params.id, req.valid.body));
});
payrollRoutes.get('/slips/:id/pdf', ownOrManage, validate({ params: uuidParam }), async (req, res) => {
  sendFile(res, await service.slipPdf(req.auth, req.valid.params.id));
});
