const select = {
  id: true, code: true, name: true, status: true, contactEmail: true, contactPhone: true,
  address: true, city: true, state: true, postalCode: true, timezone: true, createdAt: true, updatedAt: true,
};
export const find = (tx, schoolId) => tx.school.findUnique({ where: { id: schoolId }, select });
export const update = (tx, schoolId, data) => tx.school.update({ where: { id: schoolId }, data, select });
export const userCounts = (tx, schoolId) => tx.$queryRaw`
  SELECT r.key, r.name, count(u.id)::int AS total
  FROM roles r
  LEFT JOIN user_roles ur ON ur.role_id = r.id
  LEFT JOIN users u ON u.id = ur.user_id AND u.status <> 'DISABLED'
  WHERE r.school_id = ${schoolId}::uuid
  GROUP BY r.id, r.key, r.name, r.is_system
  ORDER BY r.is_system DESC, r.name`;
