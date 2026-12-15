import { z } from 'zod';
import { pagination } from '../../utils/validation.js';

export const listQuery = z.object({
  ...pagination,
  action: z.string().trim().max(80).regex(/^[a-z_.]*$/).optional(),
  actorId: z.uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
