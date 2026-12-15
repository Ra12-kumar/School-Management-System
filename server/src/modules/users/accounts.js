// Creates or reuses the sign in account behind a teacher, staff member, student or parent.
import { issuePasswordLink } from '../auth/auth.passwordLinks.js';
import { badRequest } from '../../utils/errors.js';
import { assertWithinOwnAuthority } from '../roles/roles.policy.js';

const include = { userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } } };

export async function ensureAccount(tx, auth, { email, fullName, phone, roleKey }) {
  const { schoolId } = auth;
  const role = await tx.role.findUnique({
    where: { schoolId_key: { schoolId, key: roleKey } },
    include: { rolePermissions: { include: { permission: true } } },
  });
  if (!role) throw badRequest('That role is not available');
  assertWithinOwnAuthority(auth, [role]);

  const existing = await tx.user.findUnique({ where: { schoolId_email: { schoolId, email } }, include });
  if (existing) {
    assertWithinOwnAuthority(auth, existing.userRoles.map((ur) => ur.role));
    if (existing.status === 'DISABLED') throw badRequest('The account with this email is disabled. Enable it first.');
    if (!existing.userRoles.some((ur) => ur.roleId === role.id)) {
      await tx.userRole.create({ data: { schoolId, userId: existing.id, roleId: role.id } });
    }
    return { userId: existing.id, activation: null };
  }

  const user = await tx.user.create({ data: { schoolId, email, fullName, phone: phone || null } });
  await tx.userRole.create({ data: { schoolId, userId: user.id, roleId: role.id } });
  return { userId: user.id, activation: await issuePasswordLink(tx, schoolId, user.id, 72) };
}
