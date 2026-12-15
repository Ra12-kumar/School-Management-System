export const publicSelect = {
  id: true, email: true, fullName: true, phone: true, status: true, mfaEnabled: true,
  lastLoginAt: true, createdAt: true,
  userRoles: { select: { role: { select: { id: true, key: true, name: true } } } },
};

export async function list(tx, schoolId, { page, pageSize, search, status, roleId, sort, order }) {
  const where = {
    schoolId,
    ...(status && { status }),
    ...(roleId && { userRoles: { some: { roleId } } }),
    ...(search && {
      OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search.toLowerCase() } }],
    }),
  };
  const items = await tx.user.findMany({
    where, select: publicSelect, orderBy: [{ [sort]: order }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
  });
  const total = await tx.user.count({ where });
  return { items, total, page, pageSize };
}

export const findById = (tx, schoolId, id) => tx.user.findUnique({ where: { schoolId_id: { schoolId, id } }, select: publicSelect });
export const hasPassword = async (tx, schoolId, id) =>
  Boolean((await tx.user.findUnique({ where: { schoolId_id: { schoolId, id } }, select: { passwordHash: true } }))?.passwordHash);
export const create = (tx, data) => tx.user.create({ data, select: { id: true } });
export const update = (tx, schoolId, id, data) => tx.user.update({ where: { schoolId_id: { schoolId, id } }, data, select: { id: true } });
export const setRoles = async (tx, schoolId, userId, roleIds) => {
  await tx.userRole.deleteMany({ where: { schoolId, userId } });
  await tx.userRole.createMany({ data: roleIds.map((roleId) => ({ schoolId, userId, roleId })) });
};

// Row lock serialises concurrent changes to admin membership.
export const lockAdminRole = (tx, schoolId) =>
  tx.$queryRaw`SELECT id FROM roles WHERE school_id = ${schoolId}::uuid AND key = 'admin' FOR UPDATE`;

export const countOtherActiveAdmins = (tx, schoolId, userId) =>
  tx.user.count({ where: { schoolId, id: { not: userId }, status: 'ACTIVE', userRoles: { some: { role: { key: 'admin' } } } } });
