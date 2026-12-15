export async function findAuthContext(tx, { schoolId, userId, sessionId }) {
  const rows = await tx.$queryRaw`
    SELECT u.full_name, u.email, u.status::text AS status, u.mfa_enabled,
           s.status::text AS school_status, s.name AS school_name, s.code AS school_code, s.timezone,
           ARRAY(SELECT r.key::text FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                 WHERE ur.user_id = u.id) AS roles,
           ARRAY(SELECT DISTINCT p.key::text FROM user_roles ur
                 JOIN role_permissions rp ON rp.role_id = ur.role_id
                 JOIN permissions p ON p.id = rp.permission_id
                 WHERE ur.user_id = u.id) AS permissions
    FROM sessions se
    JOIN users u ON u.id = se.user_id AND u.school_id = se.school_id
    JOIN schools s ON s.id = se.school_id
    WHERE se.id = ${sessionId}::uuid AND se.user_id = ${userId}::uuid AND se.school_id = ${schoolId}::uuid
      AND se.revoked_at IS NULL AND se.expires_at > now()`;
  return rows[0] ?? null;
}

export const findUserByEmail = (tx, schoolId, email) =>
  tx.user.findUnique({ where: { schoolId_email: { schoolId, email } } });

export const findUserById = (tx, schoolId, id) =>
  tx.user.findUnique({ where: { schoolId_id: { schoolId, id } } });

export const updateUser = (tx, schoolId, id, data) =>
  tx.user.update({ where: { schoolId_id: { schoolId, id } }, data });

export const createSession = (tx, data) => tx.session.create({ data });
export const createRefreshToken = (tx, data) => tx.refreshToken.create({ data });

export const findRefreshToken = (tx, tokenHash) =>
  tx.refreshToken.findUnique({ where: { tokenHash }, include: { session: { include: { user: true } } } });

export const consumeRefreshToken = (tx, id) =>
  tx.refreshToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });

export const revokeSessions = (tx, schoolId, where) =>
  tx.session.updateMany({ where: { ...where, schoolId, revokedAt: null }, data: { revokedAt: new Date() } });

export const listSessions = (tx, schoolId, userId) =>
  tx.session.findMany({
    where: { schoolId, userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastUsedAt: true },
    orderBy: { lastUsedAt: 'desc' },
  });

export const deletePasswordTokens = (tx, schoolId, userId) =>
  tx.passwordToken.deleteMany({ where: { schoolId, userId } });

export const createPasswordToken = (tx, data) => tx.passwordToken.create({ data });

export const findPasswordToken = (tx, tokenHash) =>
  tx.passwordToken.findUnique({ where: { tokenHash }, include: { user: true } });

export const consumePasswordToken = (tx, id) =>
  tx.passwordToken.updateMany({ where: { id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
