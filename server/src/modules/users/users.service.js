import { withTenant } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { issuePasswordLink } from '../auth/auth.passwordLinks.js';
import { deletePasswordTokens, revokeSessions } from '../auth/auth.repository.js';
import { ADMIN_ROLE_KEY } from '../roles/permissions.catalog.js';
import { assertWithinOwnAuthority } from '../roles/roles.policy.js';
import * as roleRepo from '../roles/roles.repository.js';
import * as repo from './users.repository.js';

const INVITE_HOURS = 72;
const present = ({ userRoles, ...user }) => ({ ...user, roles: userRoles.map((ur) => ur.role) });

async function assignableRoles(tx, auth, roleIds) {
  const roles = await roleRepo.findByIds(tx, auth.schoolId, roleIds);
  // Ids from another school are simply not found here.
  if (roles.length !== roleIds.length) throw badRequest('One of the selected roles does not exist');
  assertWithinOwnAuthority(auth, roles);
  return roles;
}

async function manageableUser(tx, auth, id) {
  const user = await repo.findById(tx, auth.schoolId, id);
  if (!user) throw notFound('User');
  if (user.id !== auth.userId) {
    const held = await roleRepo.findByIds(tx, auth.schoolId, user.userRoles.map((ur) => ur.role.id));
    assertWithinOwnAuthority(auth, held);
  }
  return user;
}

export const list = (auth, query) =>
  withTenant(auth.schoolId, async (tx) => {
    const result = await repo.list(tx, auth.schoolId, query);
    return { ...result, items: result.items.map(present) };
  });

export const get = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const user = await repo.findById(tx, auth.schoolId, id);
    if (!user) throw notFound('User');
    return present(user);
  });

export async function create(auth, { fullName, email, phone, roleIds }) {
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      const roles = await assignableRoles(tx, auth, roleIds);
      const { id } = await repo.create(tx, { schoolId: auth.schoolId, fullName, email, phone: phone || null });
      await repo.setRoles(tx, auth.schoolId, id, roleIds);
      const activation = await issuePasswordLink(tx, auth.schoolId, id, INVITE_HOURS);
      await record(tx, auth, { action: 'user.created', entityType: 'user', entityId: id, metadata: { roles: roles.map((r) => r.name) } });
      return { user: present(await repo.findById(tx, auth.schoolId, id)), activation };
    });
  } catch (err) {
    if (err.code === 'P2002') throw conflict('A user with that email already exists in this school');
    throw err;
  }
}

export const update = (auth, id, { fullName, phone, status, roleIds }) =>
  withTenant(auth.schoolId, async (tx) => {
    await repo.lockAdminRole(tx, auth.schoolId);
    const user = await manageableUser(tx, auth, id);
    if (id === auth.userId && (status || roleIds)) throw forbidden('You cannot change your own roles or status');

    const wasAdmin = user.userRoles.some((ur) => ur.role.key === ADMIN_ROLE_KEY);
    const roles = roleIds && (await assignableRoles(tx, auth, roleIds));

    const losesAdmin = wasAdmin && (status === 'DISABLED' || (roles && !roles.some((r) => r.key === ADMIN_ROLE_KEY)));
    if (losesAdmin && !(await repo.countOtherActiveAdmins(tx, auth.schoolId, id))) {
      throw conflict('A school must keep at least one active Admin');
    }

    let nextStatus = status;
    // Someone who never set a password goes back to invited, not active.
    if (status === 'ACTIVE') nextStatus = (await repo.hasPassword(tx, auth.schoolId, id)) ? 'ACTIVE' : 'INVITED';

    await repo.update(tx, auth.schoolId, id, {
      fullName,
      phone: phone === '' ? null : phone,
      status: nextStatus,
      ...(nextStatus === 'ACTIVE' && { failedLoginCount: 0, lockedUntil: null }),
    });
    if (roleIds) await repo.setRoles(tx, auth.schoolId, id, roleIds);
    if (status === 'DISABLED') {
      await revokeSessions(tx, auth.schoolId, { userId: id });
      await deletePasswordTokens(tx, auth.schoolId, id);
    }
    await record(tx, auth, {
      action: status === 'DISABLED' ? 'user.disabled' : 'user.updated',
      entityType: 'user',
      entityId: id,
      metadata: { ...(status && { status: nextStatus }), ...(roles && { roles: roles.map((r) => r.name) }) },
    });
    return present(await repo.findById(tx, auth.schoolId, id));
  });

export const passwordLink = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    if (id === auth.userId) throw forbidden('Use My account to change your own password');
    const user = await manageableUser(tx, auth, id);
    if (user.status === 'DISABLED') throw conflict('Enable the account first');
    const link = await issuePasswordLink(tx, auth.schoolId, id, INVITE_HOURS);
    await record(tx, auth, { action: 'user.password_link_issued', entityType: 'user', entityId: id });
    return link;
  });
