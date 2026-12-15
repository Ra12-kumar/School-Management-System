import { z } from 'zod';
import { email, pagination, personName, phone } from '../../utils/validation.js';
import { date, format, ids, int, optional } from '../common/schemas.js';

export const listQuery = z.object({
  ...pagination,
  search: z.string().trim().max(100).optional(),
  classId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  academicYearId: z.uuid().optional(),
  status: z.enum(['ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'PASSED_OUT']).optional(),
});
export const exportQuery = listQuery.extend({ format });
export const updateStudent = z.object({
  fullName: personName.optional(),
  dateOfBirth: date.optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  address: optional(z.string().trim().max(500)),
});
export const guardian = z.object({
  relation: z.enum(['FATHER', 'MOTHER', 'GUARDIAN']),
  fullName: personName,
  phone: optional(phone),
  email: optional(email),
  isPrimary: z.boolean().default(false),
});
export const placement = z.object({ academicYearId: z.uuid(), sectionId: z.uuid(), rollNo: optional(int(1, 10_000)) });
export const promote = z.object({
  fromYearId: z.uuid(),
  toYearId: z.uuid(),
  studentIds: ids(300),
  outcome: z.enum(['PROMOTED', 'DETAINED', 'PASSED_OUT']),
  toSectionId: z.uuid().optional(),
});
export const leave = z.object({ status: z.enum(['TRANSFERRED', 'WITHDRAWN']), note: z.string().trim().min(3).max(500) });
export const documentQuery = z.object({ kind: z.string().trim().min(2).max(40) });
