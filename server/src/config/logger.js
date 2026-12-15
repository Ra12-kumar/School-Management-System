import pino from 'pino';
import { env } from './env.js';

// Database errors quote the query, including names, contacts and hashes. Keep only where it failed.
export function safeError(err) {
  if (!String(err?.name).startsWith('PrismaClient')) return pino.stdSerializers.err(err);
  const stack = String(err.stack).split('\n').filter((line) => /^\s+at /.test(line)).join('\n');
  return { type: err.name, code: err.code, stack };
}

export const logger = pino({
  serializers: { err: safeError },
  level: process.env.LOG_LEVEL ?? (env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
});
