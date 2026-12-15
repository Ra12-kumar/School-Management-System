import { z } from 'zod';

const name = z.string().trim().min(2).max(80);
const description = z.string().trim().max(200).optional();
const permissionKeys = z.array(z.string().max(80)).max(100).transform((a) => [...new Set(a)]);

export const createRole = z.object({ name, description, permissionKeys });
export const updateRole = z
  .object({ name: name.optional(), description, permissionKeys: permissionKeys.optional() })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
