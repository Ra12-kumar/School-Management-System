import { z } from 'zod';
import { pagination } from '../../utils/validation.js';
import { date, format, id, ids, int, money, optional, text } from '../common/schemas.js';

const positive = money.refine((v) => Number(v) > 0, 'Enter an amount above zero');
export const METHODS = ['CASH', 'CHEQUE', 'BANK_TRANSFER', 'UPI', 'CARD', 'ONLINE'];
const counterMethod = z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER', 'UPI', 'CARD']);

export const category = z.object({ name: text(80), description: optional(text(300)) });

const item = z.object({
  categoryId: id,
  amount: positive,
  frequency: z.enum(['ADMISSION', 'ONCE', 'MONTHLY', 'QUARTERLY', 'YEARLY']),
  firstDueDate: date,
});
export const structure = z.object({
  academicYearId: id,
  classId: id,
  name: text(120),
  lateFee: money.default('0'),
  graceDays: int(0, 90).default(0),
  items: z.array(item).min(1).max(40),
});
export const structureUpdate = z.object({
  name: text(120).optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  lateFee: money.optional(),
  graceDays: int(0, 90).optional(),
});
export const structureItem = item;
export const assign = z.object({ studentIds: ids().optional() });
export const structureQuery = z.object({ academicYearId: id.optional(), classId: id.optional() });

export const charge = z.object({ title: text(160), amount: positive, dueDate: date, categoryId: optional(id) });
export const discount = z.object({ kind: z.enum(['DISCOUNT', 'SCHOLARSHIP', 'WAIVER']), amount: positive, reason: text(300) });
export const reason = z.object({ reason: text(300) });

export const payment = z.object({
  amount: positive,
  method: counterMethod,
  reference: optional(text(120)),
  paidOn: date.optional(),
  allocations: z.array(z.object({ obligationId: id, amount: positive })).max(100).optional(),
});
export const refund = z.object({ amount: positive, method: counterMethod, reason: text(300) });
export const reconcile = z.object({ reconciled: z.boolean() });
export const order = z.object({ amount: positive });
export const idempotencyKey = z.string().trim().min(8, 'Send an Idempotency-Key header').max(100);

const range = { from: date.optional(), to: date.optional() };
const paymentFilters = { method: z.enum(METHODS).optional(), status: z.enum(['SUCCEEDED', 'REVERSED']).optional(), ...range };
export const paymentQuery = z.object({ ...pagination, ...paymentFilters });
export const paymentExport = z.object({ format, ...paymentFilters });
const outstandingFilters = {
  classId: id.optional(),
  academicYearId: id.optional(),
  overdueOnly: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
};
export const outstandingQuery = z.object({ ...pagination, ...outstandingFilters });
export const outstandingExport = z.object({ format, ...outstandingFilters });
export const summaryQuery = z.object({ academicYearId: id.optional() });
