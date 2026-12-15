import { randomUUID } from 'node:crypto';
import { withTenant } from '../../db/index.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { ADMIN_ONLY_KEYS, ADMIN_ROLE_KEY, ALL_PERMISSION_KEYS, PERMISSIONS, SYSTEM_ROLES } from './permissions.catalog.js';
import { permissionKeys } from './roles.policy.js';
import * as repo from './roles.repository.js';

export async function createSystemRoles(tx, schoolId) {
  const roles = SYSTEM_ROLES.map((r) => ({ ...r, id: randomUUID() }));
  await repo.createMany(tx, roles.map(({ id, key, name, description }) => ({ id, schoolId, key, name, description, isSystem: true })));
  await repo.addPermissions(tx, schoolId, roles.flatMap((r) => r.permissions.map((key) => ({ roleId: r.id, key }))));
  return roles.find((r) => r.key === ADMIN_ROLE_KEY).id;
}

const present = (role) => ({
  id: role.id,
  key: role.key,
  name: role.name,
  description: role.description,
  isSystem: role.isSystem,
  userCount: role._count.userRoles,
  permissions: role.key === ADMIN_ROLE_KEY ? ALL_PERMISSION_KEYS : permissionKeys(role),
});

export const list = (auth) => withTenant(auth.schoolId, async (tx) => (await repo.list(tx, auth.schoolId)).map(present));

export const permissions = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    const available = new Set(PERMISSIONS.filter((p) => p.available).map((p) => p.key));
    return (await repo.listPermissions(tx)).map((p) => ({ ...p, available: available.has(p.key) }));
  });

function checkGrant(keys) {
  const unknown = keys.filter((k) => !ALL_PERMISSION_KEYS.includes(k));
  if (unknown.length) throw badRequest(`Unknown permission: ${unknown.join(', ')}`);
  const reserved = keys.filter((k) => ADMIN_ONLY_KEYS.has(k));
  if (reserved.length) throw forbidden(`Only Admin can hold: ${reserved.join(', ')}`);
}

const nameTaken = (err) => (err.code === 'P2002' ? conflict('A role with that name already exists') : err);

export async function create(auth, { name, description, permissionKeys: keys }) {
  checkGrant(keys);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      const { id } = await repo.create(tx, { schoolId: auth.schoolId, key: `custom-${slug}-${randomUUID().slice(0, 8)}`, name, description });
      await repo.addPermissions(tx, auth.schoolId, keys.map((key) => ({ roleId: id, key })));
      await record(tx, auth, { action: 'role.created', entityType: 'role', entityId: id, metadata: { name, permissions: keys } });
      return present(await repo.findById(tx, auth.schoolId, id));
    });
  } catch (err) {
    throw nameTaken(err);
  }
}

async function editableRole(tx, auth, id) {
  const role = await repo.findById(tx, auth.schoolId, id);
  if (!role) throw notFound('Role');
  if (role.key === ADMIN_ROLE_KEY) throw forbidden('The Admin role cannot be changed');
  return role;
}

export async function update(auth, id, { name, description, permissionKeys: keys }) {
  if (keys) checkGrant(keys);
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      const role = await editableRole(tx, auth, id);
      if (role.isSystem && name && name !== role.name) throw forbidden('Built in roles cannot be renamed');
      await repo.update(tx, auth.schoolId, id, { name, description });
      if (keys) {
        await repo.clearPermissions(tx, auth.schoolId, id);
        await repo.addPermissions(tx, auth.schoolId, keys.map((key) => ({ roleId: id, key })));
      }
      await record(tx, auth, {
        action: 'role.updated',
        entityType: 'role',
        entityId: id,
        metadata: keys ? { before: permissionKeys(role), after: keys } : { name: name ?? role.name },
      });
      return present(await repo.findById(tx, auth.schoolId, id));
    });
  } catch (err) {
    throw nameTaken(err);
  }
}

export const remove = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const role = await editableRole(tx, auth, id);
    if (role.isSystem) throw forbidden('Built in roles cannot be deleted');
    if (role._count.userRoles) throw conflict('Remove this role from all users before deleting it');
    await repo.remove(tx, auth.schoolId, id);
    await record(tx, auth, { action: 'role.deleted', entityType: 'role', entityId: id, metadata: { name: role.name } });
  });
