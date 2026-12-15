import { z } from 'zod';
import { email, pagination, personName, phone } from '../../utils/validation.js';

const roleIds = z.array(z.uuid()).min(1, 'Select at least one role').max(10).transform((a) => [...new Set(a)]);
const optionalPhone = z.union([z.literal(''), phone]).optional();

export const listQuery = z.object({
  ...pagination,
  search: z.string().trim().max(100).optional(),
  status: z.enum(['INVITED', 'ACTIVE', 'DISABLED']).optional(),
  roleId: z.uuid().optional(),
  sort: z.enum(['fullName', 'email', 'createdAt', 'lastLoginAt']).default('fullName'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export const createUser = z.object({ fullName: personName, email, phone: optionalPhone, roleIds });
export const updateUser = z
  .object({ fullName: personName.optional(), phone: optionalPhone, status: z.enum(['ACTIVE', 'DISABLED']).optional(), roleIds: roleIds.optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
