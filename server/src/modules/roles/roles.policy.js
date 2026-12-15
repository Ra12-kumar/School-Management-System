import { forbidden } from '../../utils/errors.js';
import { ADMIN_ROLE_KEY } from './permissions.catalog.js';

export const permissionKeys = (role) => role.rolePermissions.map((rp) => rp.permission.key);

// These only ever expose the holder's own records, so granting them is not an escalation.
const OWN_RECORD_KEYS = new Set(['self.read', 'children.read', 'timetable.read_own', 'payslips.read_own']);

// Nobody can hand out, or act on a holder of, more than they hold themselves.
export function assertWithinOwnAuthority(auth, roles) {
  if (auth.isAdmin) return;
  for (const role of roles) {
    if (role.key === ADMIN_ROLE_KEY || permissionKeys(role).some((k) => !OWN_RECORD_KEYS.has(k) && !auth.permissions.has(k))) {
      throw forbidden('This involves a role with more access than yours');
    }
  }
}
