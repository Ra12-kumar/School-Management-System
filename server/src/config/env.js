import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Values already present in the environment win over the file.
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'must be 64 hex characters'),
  APP_ORIGIN: z.url().transform((v) => new URL(v).origin),
  REDIS_URL: z.string().optional(),
  ALLOW_SCHOOL_REGISTRATION: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  DEV_LOG_RESET_LINKS: flag,
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_DIR: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  WHATSAPP_LANGUAGE: z.string().default('en'),
  // Added to phone numbers saved without a + prefix.
  DEFAULT_COUNTRY_CODE: z.string().regex(/^\d{1,3}$/).default('91'),
  // Public website. Blank values mean "not set".
  SITE_NAME: z.string().max(60).optional().transform((v) => v || 'School Management'),
  SITE_INDEXING: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  CANONICAL_REDIRECT: flag,
  CONTACT_EMAIL: z.union([z.literal(''), z.email()]).optional(),
  CONTACT_PHONE: z.string().regex(/^[+0-9 ()-]{0,20}$/).optional(),
  CONTACT_WHATSAPP: z.string().regex(/^[+0-9 ()-]{0,20}$/).optional(),
  GA_MEASUREMENT_ID: z.union([z.literal(''), z.string().regex(/^G-[A-Z0-9]+$/)]).optional(),
  GOOGLE_SITE_VERIFICATION: z.string().regex(/^[\w-]{0,100}$/).optional(),
  // For a single small server. Larger setups run the worker process instead.
  RUN_SCHEDULER: flag,
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names and reasons only. Values are never printed.
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${problems}`);
}

// A hand typed placeholder must not protect real records. The names are reported, never the values.
if (parsed.data.NODE_ENV === 'production') {
  const weak = ['JWT_ACCESS_SECRET', 'ENCRYPTION_KEY'].filter((name) => new Set(parsed.data[name]).size < 10);
  if (weak.length) throw new Error(`Invalid environment configuration: ${weak.join(', ')} is too predictable. Generate a random value.`);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
