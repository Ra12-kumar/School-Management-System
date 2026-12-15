export const insert = (tx, data) => tx.auditLog.create({ data, select: { id: true } });

export async function list(tx, schoolId, { page, pageSize, action, actorId, from, to }) {
  const where = {
    schoolId,
    ...(action && { action: { startsWith: action } }),
    ...(actorId && { actorId }),
    ...((from || to) && { createdAt: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
  };
  const [items, total] = [
    await tx.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
    await tx.auditLog.count({ where }),
  ];
  return { items, total, page, pageSize };
}
