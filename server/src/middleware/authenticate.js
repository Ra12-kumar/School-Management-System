import { withTenant } from '../db/index.js';
import { verifyAccessToken } from '../modules/auth/auth.tokens.js';
import { findAuthContext } from '../modules/auth/auth.repository.js';
import { ADMIN_ROLE_KEY, ALL_PERMISSION_KEYS } from '../modules/roles/permissions.catalog.js';
import { unauthorized } from '../utils/errors.js';

// The tenant comes only from the signed token and is re-checked against the session row,
// so revocation, disabling and permission changes apply on the next request.
export async function loadAuth(claims) {
  const row = await withTenant(claims.school, (tx) =>
    findAuthContext(tx, { schoolId: claims.school, userId: claims.sub, sessionId: claims.sid }),
  );
  if (!row || row.status !== 'ACTIVE' || row.school_status !== 'ACTIVE') {
    throw unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');
  }

  const isAdmin = row.roles.includes(ADMIN_ROLE_KEY);
  return {
    userId: claims.sub,
    schoolId: claims.school,
    sessionId: claims.sid,
    fullName: row.full_name,
    email: row.email,
    mfaEnabled: row.mfa_enabled,
    school: { id: claims.school, name: row.school_name, code: row.school_code, timezone: row.timezone },
    roles: row.roles,
    isAdmin,
    permissions: new Set(isAdmin ? ALL_PERMISSION_KEYS : row.permissions),
  };
}

export async function authenticate(req, _res, next) {
  const header = req.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) throw unauthorized();
  req.auth = { ...(await loadAuth(verifyAccessToken(header.slice(7)))), ip: req.ip };
  next();
}
