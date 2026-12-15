const include = { rolePermissions: { include: { permission: { select: { key: true } } } }, _count: { select: { userRoles: true } } };

export const list = (tx, schoolId) => tx.role.findMany({ where: { schoolId }, include, orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] });
export const findById = (tx, schoolId, id) => tx.role.findUnique({ where: { schoolId_id: { schoolId, id } }, include });
export const findByIds = (tx, schoolId, ids) => tx.role.findMany({ where: { schoolId, id: { in: ids } }, include });
export const listPermissions = (tx) => tx.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] });
export const createMany = (tx, data) => tx.role.createMany({ data });
export const create = (tx, data) => tx.role.create({ data, select: { id: true } });
export const update = (tx, schoolId, id, data) => tx.role.update({ where: { schoolId_id: { schoolId, id } }, data });
export const remove = (tx, schoolId, id) => tx.role.delete({ where: { schoolId_id: { schoolId, id } } });
export const clearPermissions = (tx, schoolId, roleId) => tx.rolePermission.deleteMany({ where: { schoolId, roleId } });

export async function addPermissions(tx, schoolId, grants) {
  const permissions = await tx.permission.findMany({ select: { id: true, key: true } });
  const idOf = new Map(permissions.map((p) => [p.key, p.id]));
  const data = grants.map(({ roleId, key }) => {
    const permissionId = idOf.get(key);
    if (!permissionId) throw new Error(`Permission ${key} is missing. Run db:setup.`);
    return { schoolId, roleId, permissionId };
  });
  await tx.rolePermission.createMany({ data });
}
