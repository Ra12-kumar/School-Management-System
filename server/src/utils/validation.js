import { z } from 'zod';

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
// Length alone lets through the passwords that are guessed first. Applies only to new passwords;
// signing in with an existing one is unaffected.
const COMMON = /^(password|passw0rd|qwerty|welcome|admin|administrator|school|letmein|iloveyou|changeme|abcdef)[\W_]*\d*[\W_]*$|^(1234567890|0987654321|qwertyuiop|abcdefghij)/i;
const guessable = (value) => new Set(value.toLowerCase()).size < 5 || COMMON.test(value);

export const password = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128, 'Use at most 128 characters')
  .refine((value) => !guessable(value), 'This password is too easy to guess. Try a few unrelated words.');
export const personName = z.string().trim().min(2, 'Enter the full name').max(120);
export const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 -]{7,20}$/, 'Enter a valid phone number');
export const uuidParam = z.object({ id: z.uuid() });
export const pagination = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
