import { z } from 'zod';
import { email, personName, phone } from '../../utils/validation.js';
import { date, optional } from '../common/schemas.js';

const name = optional(z.string().trim().max(120));
// Taken as typed, without spaces or hyphens. The length limit only protects the database column.
const aadhaar = z.string().max(50).transform((v) => v.replace(/[\s-]/g, '') || null);

export const enrolStudent = z.object({
  sectionId: z.uuid(),
  fullName: personName,
  fatherName: name,
  motherName: name,
  dateOfBirth: date.refine((d) => d < new Date(), 'Must be in the past'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  mobile: optional(phone),
  email: optional(email),
  parentPhone: phone,
  parentEmail: optional(email),
  address: z.string().trim().min(5, 'Enter the complete address').max(500),
  aadhaar: optional(aadhaar),
  aadhaarConsent: z.boolean().default(false),
  admissionDate: date.refine((d) => d.getTime() <= Date.now() + 86_400_000, 'Cannot be in the future'),
  previousSchool: optional(z.string().trim().max(160)),
  previousClass: optional(z.string().trim().max(40)),
});
