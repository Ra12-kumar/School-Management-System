import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';

export const ACCESS_TTL_SECONDS = 10 * 60;
export const REFRESH_TTL_DAYS = 14;
const options = { issuer: 'school-crm', audience: 'school-crm-api' };

export const signAccessToken = ({ userId, schoolId, sessionId }) =>
  jwt.sign({ sid: sessionId, school: schoolId }, env.JWT_ACCESS_SECRET, {
    ...options,
    algorithm: 'HS256',
    subject: userId,
    expiresIn: ACCESS_TTL_SECONDS,
  });

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { ...options, algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw unauthorized('Access token expired', 'TOKEN_EXPIRED');
    throw unauthorized();
  }
}
