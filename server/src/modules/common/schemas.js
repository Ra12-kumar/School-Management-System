import { z } from 'zod';

export const optional = (schema) => z.union([z.literal('').transform(() => null), schema]).nullable().optional();
export const text = (max, min = 1) => z.string().trim().min(min, 'Required').max(max);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Enter a date')
  .transform((s) => new Date(`${s.slice(0, 10)}T00:00:00Z`))
  .refine((d) => !Number.isNaN(d.getTime()), 'Enter a real date');
export const int = (min, max) => z.coerce.number().int().min(min).max(max);
// Money travels as a string and is stored as NUMERIC(12,2). It never becomes a float sum.
export const money = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,2})?$/, 'Enter an amount with up to 2 decimals'));
export const id = z.uuid();
export const ids = (max = 500) => z.array(z.uuid()).min(1).max(max).transform((a) => [...new Set(a)]);
export const format = z.enum(['xlsx', 'pdf']).default('xlsx');

// For PATCH bodies. Unlike .partial(), absent fields stay absent even when the field has a default.
export const patch = (schema) =>
  z.object(
    Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => [key, (field instanceof z.ZodDefault ? field.unwrap() : field).optional()])),
  );
