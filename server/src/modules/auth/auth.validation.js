import { z } from 'zod';
import { email, password, personName } from '../../utils/validation.js';

const schoolCode = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'Use 3 to 40 lower case letters, numbers or hyphens');

export const register = z.object({
  school: z.object({ name: z.string().trim().min(3).max(160), code: schoolCode }),
  admin: z.object({ fullName: personName, email, password }),
  acceptTerms: z.literal(true, { error: 'You must accept the terms to continue' }),
});

export const login = z.object({
  schoolCode,
  email,
  password: z.string().min(1).max(128),
  code: z.string().trim().max(20).optional(),
});

export const forgotPassword = z.object({ schoolCode, email });
export const setPassword = z.object({ token: z.string().min(20).max(200), password });
export const changePassword = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const confirmPassword = z.object({ password: z.string().min(1).max(128) });
export const mfaCode = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6 digit code') });
