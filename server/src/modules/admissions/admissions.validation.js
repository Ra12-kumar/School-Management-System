import { z } from 'zod';
import { email, pagination, personName, phone } from '../../utils/validation.js';
import { date, format, int, optional } from '../common/schemas.js';

const fields = {
  studentName: personName,
  dateOfBirth: date.refine((d) => d < new Date(), 'Must be in the past'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  fatherName: optional(z.string().trim().max(120)),
  motherName: optional(z.string().trim().max(120)),
  parentPhone: phone,
  parentEmail: optional(email),
  address: optional(z.string().trim().max(500)),
  previousSchool: optional(z.string().trim().max(160)),
  previousClass: optional(z.string().trim().max(40)),
  classId: z.uuid(),
  academicYearId: z.uuid(),
};
export const createAdmission = z.object({
  ...fields,
  status: z.enum(['INQUIRY', 'APPLICATION']).default('INQUIRY'),
  // Set for a returning student.
  studentId: z.uuid().optional(),
});
export const updateAdmission = z.object(fields).partial();
export const transition = z.object({
  status: z.enum(['APPLICATION', 'VERIFICATION', 'APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});
export const enroll = z.object({
  sectionId: z.uuid(),
  rollNo: optional(int(1, 10_000)),
  admissionDate: date,
  studentEmail: optional(email),
  createParentAccount: z.boolean().default(false),
});
export const listQuery = z.object({
  ...pagination,
  search: z.string().trim().max(100).optional(),
  status: z.enum(['INQUIRY', 'APPLICATION', 'VERIFICATION', 'APPROVED', 'ENROLLED', 'REJECTED']).optional(),
  classId: z.uuid().optional(),
  academicYearId: z.uuid().optional(),
});
export const exportQuery = listQuery.extend({ format });
