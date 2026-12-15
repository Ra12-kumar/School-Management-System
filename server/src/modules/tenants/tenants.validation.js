import { z } from 'zod';
import { email, phone } from '../../utils/validation.js';

const optional = (schema) => z.union([z.literal('').transform(() => null), schema]).nullable().optional();
const text = (max) => optional(z.string().trim().max(max));

export const updateSchool = z
  .object({
    name: z.string().trim().min(3).max(160).optional(),
    contactEmail: optional(email),
    contactPhone: optional(phone),
    address: text(500),
    city: text(100),
    state: text(100),
    postalCode: optional(z.string().trim().regex(/^[A-Za-z0-9 -]{3,12}$/, 'Enter a valid postal code')),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
