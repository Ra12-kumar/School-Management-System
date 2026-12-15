import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF defence: browsers attach Origin to cross site writes, and a custom header
// cannot be sent cross origin without a CORS preflight that we refuse.
export function originCheck(req, _res, next) {
  if (SAFE.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== env.APP_ORIGIN) return next(forbidden('Request origin is not allowed'));
  next();
}

export function requireClientHeader(req, _res, next) {
  if (req.get('x-requested-with') !== 'school-crm') return next(forbidden('Missing client header'));
  next();
}
