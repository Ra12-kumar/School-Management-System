import { z } from 'zod';
import { date, int, text } from '../common/schemas.js';

export const yearFields = z.object({ name: text(20), startDate: date, endDate: date, isCurrent: z.boolean().default(false) });
export const year = yearFields.refine((v) => v.endDate > v.startDate, { path: ['endDate'], message: 'Must be after the start date' });
export const schoolClass = z.object({ name: text(40), sortOrder: int(0, 100).default(0) });
export const section = z.object({ classId: z.uuid(), name: text(20), capacity: int(1, 200).default(40) });
export const subject = z.object({ code: text(20), name: text(80) });
export const classSubject = z.object({ classId: z.uuid(), subjectId: z.uuid() });
