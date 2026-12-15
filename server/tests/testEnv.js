import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Fixed values for a throwaway database on this machine. Nothing here is a real secret,
// and tests never read the database addresses from .env.
export const PG = { port: 54329, user: 'postgres', password: 'test-owner-password', database: 'school_crm_test' };

export const testEnv = {
  NODE_ENV: 'test',
  DIRECT_URL: `postgresql://${PG.user}:${PG.password}@localhost:${PG.port}/${PG.database}`,
  DATABASE_URL: `postgresql://school_app_test:test-app-password@localhost:${PG.port}/${PG.database}`,
  JWT_ACCESS_SECRET: 'test-only-jwt-secret-0123456789abcdef0123456789',
  ENCRYPTION_KEY: '0'.repeat(64),
  APP_ORIGIN: 'http://localhost:5173',
  REDIS_URL: '',
  ALLOW_SCHOOL_REGISTRATION: 'true',
  DEV_LOG_RESET_LINKS: 'false',
  TRUST_PROXY: '1',
  // Messaging credentials are blank so that no test can reach a real provider.
  SMTP_URL: '',
  MAIL_FROM: '',
  TWILIO_ACCOUNT_SID: '',
  TWILIO_AUTH_TOKEN: '',
  TWILIO_FROM: '',
  WHATSAPP_TOKEN: '',
  WHATSAPP_PHONE_NUMBER_ID: '',
  WHATSAPP_APP_SECRET: 'test-only-whatsapp-secret',
  WHATSAPP_VERIFY_TOKEN: 'test-only-verify-token',
  RAZORPAY_KEY_ID: 'rzp_test_placeholder',
  RAZORPAY_KEY_SECRET: 'test-only-gateway-key-secret',
  RAZORPAY_WEBHOOK_SECRET: 'test-only-webhook-secret',
  // Public website settings in .env must not change what the tests see.
  SITE_NAME: '',
  CONTACT_EMAIL: '',
  CONTACT_PHONE: '',
  CONTACT_WHATSAPP: '',
  GA_MEASUREMENT_ID: '',
  GOOGLE_SITE_VERIFICATION: '',
  SITE_INDEXING: 'true',
  CANONICAL_REDIRECT: 'false',
  STORAGE_DRIVER: 'local',
  STORAGE_DIR: join(tmpdir(), 'school-crm-test-files'),
};
