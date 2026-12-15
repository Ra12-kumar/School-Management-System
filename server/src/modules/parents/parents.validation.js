import { z } from 'zod';
import { email, pagination, personName, phone } from '../../utils/validation.js';
import { ids, optional } from '../common/schemas.js';

export const createParent = z.object({ fullName: personName, email, phone: optional(phone), studentIds: ids(20) });
export const links = z.object({ studentIds: z.array(z.uuid()).max(20) });
export const listQuery = z.object({ ...pagination, search: z.string().trim().max(100).optional() });
export const preferences = z.object({ phone: optional(phone), allowEmail: z.boolean(), allowSms: z.boolean(), allowWhatsapp: z.boolean() });
