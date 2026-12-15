import { z } from 'zod';
import { email, phone } from '../../utils/validation.js';
import { int, optional, text } from '../common/schemas.js';

export const location = z.object({
  name: text(120),
  address: optional(z.string().trim().max(500)),
  contactPhone: optional(phone),
  contactEmail: optional(email),
});

export const classroom = z.object({
  locationId: z.uuid(),
  name: text(80),
  roomNumber: text(20),
  building: optional(z.string().trim().max(80)),
  floor: optional(z.string().trim().max(20)),
  benchCount: int(1, 300),
  studentsPerBench: int(1, 4),
  benchesPerRow: int(1, 20).default(4),
  isAvailable: z.boolean().default(true),
});
