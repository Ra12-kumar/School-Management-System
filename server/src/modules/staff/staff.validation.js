import { z } from 'zod';
import { email, personName, phone } from '../../utils/validation.js';
import { date, int, optional, text } from '../common/schemas.js';

const person = {
  employeeId: optional(z.string().trim().max(30)),
  fullName: personName,
  email,
  phone: optional(phone),
  address: optional(z.string().trim().max(500)),
  qualification: optional(z.string().trim().max(200)),
  joiningDate: optional(date),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'LEFT']).default('ACTIVE'),
};
export const teacher = z.object({ ...person, experienceYears: optional(int(0, 60)), specializationId: optional(z.uuid()) });
export const teacherSubjects = z.object({ subjectIds: z.array(z.uuid()).max(50) });
export const staffMember = z.object({ ...person, designation: text(80) });
export const createTeacher = teacher.extend({ createAccount: z.boolean().default(false) });
export const createStaff = staffMember.extend({ createAccount: z.boolean().default(false) });
export const assignment = z.object({
  teacherId: z.uuid(),
  academicYearId: z.uuid(),
  sectionId: z.uuid(),
  subjectId: optional(z.uuid()),
  isClassTeacher: z.boolean().default(false),
});
