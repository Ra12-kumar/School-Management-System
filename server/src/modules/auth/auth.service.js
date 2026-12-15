import { randomUUID } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { findSchoolByCode, withTenant } from '../../db/index.js';
import { decrypt, encrypt, randomToken, schoolIdFromToken, sha256, tenantToken } from '../../utils/crypto.js';
import { AppError, badRequest, conflict, forbidden, notFound, unauthorized } from '../../utils/errors.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { record } from '../audit/audit.service.js';
import { createSystemRoles } from '../roles/roles.service.js';
import { issuePasswordLink } from './auth.passwordLinks.js';
import { providers } from '../notifications/providers.js';
import * as repo from './auth.repository.js';
import { REFRESH_TTL_DAYS, signAccessToken } from './auth.tokens.js';

export const TERMS_VERSION = 'draft-1';
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

const badCredentials = () =>
  unauthorized(
    'School code, email or password is incorrect. Accounts lock for 15 minutes after repeated failures.',
    'INVALID_CREDENTIALS',
  );

const actorOf = (user, ip) => ({ schoolId: user.schoolId, userId: user.id, fullName: user.fullName, ip });

async function openSession(tx, user, client) {
  const session = await repo.createSession(tx, {
    schoolId: user.schoolId,
    userId: user.id,
    userAgent: client.userAgent?.slice(0, 300),
    ipAddress: client.ip,
    expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000),
  });
  return issueTokens(tx, session);
}

async function issueTokens(tx, session) {
  const refreshToken = tenantToken(session.schoolId);
  await repo.createRefreshToken(tx, { schoolId: session.schoolId, sessionId: session.id, tokenHash: sha256(refreshToken) });
  return {
    accessToken: signAccessToken({ userId: session.userId, schoolId: session.schoolId, sessionId: session.id }),
    refreshToken,
    refreshExpiresAt: session.expiresAt,
  };
}

export async function registerSchool({ school, admin }, client) {
  if (!env.ALLOW_SCHOOL_REGISTRATION) throw forbidden('New school registration is closed');
  const passwordHash = await hashPassword(admin.password);
  const schoolId = randomUUID();
  const userId = randomUUID();

  try {
    return await withTenant(schoolId, async (tx) => {
      await tx.school.create({
        data: { id: schoolId, code: school.code, name: school.name, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION },
      });
      const adminRoleId = await createSystemRoles(tx, schoolId);
      const user = await tx.user.create({
        data: { id: userId, schoolId, email: admin.email, fullName: admin.fullName, passwordHash, status: 'ACTIVE', lastLoginAt: new Date() },
      });
      await tx.userRole.create({ data: { schoolId, userId, roleId: adminRoleId } });
      await record(tx, actorOf(user, client.ip), { action: 'school.registered', entityType: 'school', entityId: schoolId });
      return openSession(tx, user, client);
    });
  } catch (err) {
    if (err.code === 'P2002') throw conflict('That school code is already taken. Choose another.');
    throw err;
  }
}

function totpFor(user, secretBase32) {
  return new TOTP({ issuer: 'School CRM', label: user.email, secret: Secret.fromBase32(secretBase32) });
}

// Returns the time step of a valid code, or null. Steps already used are rejected by the caller.
function totpStep(user, code) {
  const delta = totpFor(user, decrypt(user.mfaSecretEnc)).validate({ token: code, window: 1 });
  return delta === null ? null : Math.floor(Date.now() / 30_000) + delta;
}

async function consumeSecondFactor(tx, user, code) {
  if (/^\d{6}$/.test(code)) {
    const step = totpStep(user, code);
    if (step === null) return false;
    const { count } = await tx.user.updateMany({
      where: { id: user.id, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] },
      data: { mfaLastStep: step },
    });
    return count === 1;
  }
  const hash = sha256(code.toLowerCase());
  const { count } = await tx.user.updateMany({
    where: { id: user.id, mfaRecoveryHashes: { has: hash } },
    data: { mfaRecoveryHashes: user.mfaRecoveryHashes.filter((h) => h !== hash) },
  });
  return count === 1;
}

async function registerFailure(tx, user, client) {
  const { failedLoginCount } = await repo.updateUser(tx, user.schoolId, user.id, { failedLoginCount: { increment: 1 } });
  const locked = failedLoginCount >= MAX_FAILURES;
  if (locked) {
    await repo.updateUser(tx, user.schoolId, user.id, {
      failedLoginCount: 0,
      lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000),
    });
  }
  await record(tx, actorOf(user, client.ip), {
    action: locked ? 'auth.account_locked' : 'auth.login_failed',
    entityType: 'user',
    entityId: user.id,
  });
}

export async function login({ schoolCode, email, password, code }, client) {
  const school = await findSchoolByCode(schoolCode);
  const user = school && (await withTenant(school.id, (tx) => repo.findUserByEmail(tx, school.id, email)));
  const passwordOk = await verifyPassword(user?.passwordHash, password);

  if (!school || !user || school.status !== 'ACTIVE' || user.status !== 'ACTIVE') throw badCredentials();
  if (user.lockedUntil && user.lockedUntil > new Date()) throw badCredentials();

  // Failures are returned, not thrown, so that the counter commits.
  const outcome = await withTenant(school.id, async (tx) => {
    if (!passwordOk) {
      await registerFailure(tx, user, client);
      return { error: badCredentials() };
    }
    if (user.mfaEnabled) {
      if (!code) return { error: unauthorized('Enter the code from your authenticator app', 'MFA_REQUIRED') };
      if (!(await consumeSecondFactor(tx, user, code))) {
        await registerFailure(tx, user, client);
        return { error: unauthorized('That code is not valid', 'MFA_INVALID') };
      }
    }
    await repo.updateUser(tx, school.id, user.id, { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() });
    await record(tx, actorOf(user, client.ip), { action: 'auth.login', entityType: 'user', entityId: user.id });
    return { tokens: await openSession(tx, user, client) };
  });

  if (outcome.error) throw outcome.error;
  return outcome.tokens;
}

const sessionEnded = () => unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');

export async function refresh(refreshToken, client) {
  const schoolId = schoolIdFromToken(refreshToken);
  if (!schoolId) throw sessionEnded();

  const tokens = await withTenant(schoolId, async (tx) => {
    const found = await repo.findRefreshToken(tx, sha256(refreshToken));
    if (!found) return null;
    const { session } = found;
    const { count } = await repo.consumeRefreshToken(tx, found.id);
    if (count === 0) {
      // A rotated token came back: assume it was copied and end the whole session.
      await repo.revokeSessions(tx, schoolId, { id: session.id });
      await record(tx, actorOf(session.user, client.ip), {
        action: 'auth.refresh_reuse_detected',
        entityType: 'session',
        entityId: session.id,
      });
      return null;
    }
    if (session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') return null;
    await tx.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
    return issueTokens(tx, session);
  });

  if (!tokens) throw sessionEnded();
  return tokens;
}

export async function logout(refreshToken) {
  const schoolId = schoolIdFromToken(refreshToken);
  if (!schoolId) return;
  await withTenant(schoolId, async (tx) => {
    const found = await repo.findRefreshToken(tx, sha256(refreshToken));
    if (found) await repo.revokeSessions(tx, schoolId, { id: found.sessionId });
  });
}

export const logoutAll = (auth) =>
  withTenant(auth.schoolId, async (tx) => {
    await repo.revokeSessions(tx, auth.schoolId, { userId: auth.userId });
    await record(tx, auth, { action: 'auth.logout_all', entityType: 'user', entityId: auth.userId });
  });

export const sessions = (auth) =>
  withTenant(auth.schoolId, async (tx) =>
    (await repo.listSessions(tx, auth.schoolId, auth.userId)).map((s) => ({ ...s, current: s.id === auth.sessionId })),
  );

export const revokeSession = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const { count } = await repo.revokeSessions(tx, auth.schoolId, { id, userId: auth.userId });
    if (!count) throw notFound('Session');
    await record(tx, auth, { action: 'auth.session_revoked', entityType: 'session', entityId: id });
  });

async function requireOwnPassword(auth, password) {
  const user = await withTenant(auth.schoolId, (tx) => repo.findUserById(tx, auth.schoolId, auth.userId));
  if (!(await verifyPassword(user.passwordHash, password))) throw badRequest('Your current password is incorrect');
  return user;
}

export async function changePassword(auth, { currentPassword, newPassword }) {
  await requireOwnPassword(auth, currentPassword);
  const passwordHash = await hashPassword(newPassword);
  await withTenant(auth.schoolId, async (tx) => {
    await repo.updateUser(tx, auth.schoolId, auth.userId, { passwordHash });
    await repo.revokeSessions(tx, auth.schoolId, { userId: auth.userId, id: { not: auth.sessionId } });
    await repo.deletePasswordTokens(tx, auth.schoolId, auth.userId);
    await record(tx, auth, { action: 'auth.password_changed', entityType: 'user', entityId: auth.userId });
  });
}

export async function forgotPassword({ schoolCode, email }) {
  const school = await findSchoolByCode(schoolCode);
  const devLog = env.DEV_LOG_RESET_LINKS && env.NODE_ENV === 'development';
  if (!school || (!devLog && !providers.EMAIL.configured())) return;
  const link = await withTenant(school.id, async (tx) => {
    const user = await repo.findUserByEmail(tx, school.id, email);
    if (!user || user.status !== 'ACTIVE') return null;
    return issuePasswordLink(tx, school.id, user.id, 1);
  });
  if (!link) return;
  if (devLog) logger.info({ link: link.url }, 'development password reset link');
  if (providers.EMAIL.configured()) {
    // Not awaited, so the response takes the same time whether or not the account exists.
    providers.EMAIL.send({
      recipient: email,
      subject: 'Reset your password',
      body: `Open this link within one hour to set a new password: ${link.url}\n\nIf you did not ask for this, ignore this message.`,
    }).catch((err) => logger.warn({ err: err.message }, 'password email not sent'));
  }
}

export async function setPassword({ token, password }, client) {
  const invalid = () => new AppError(410, 'LINK_INVALID', 'This link has expired or was already used');
  const schoolId = schoolIdFromToken(token);
  if (!schoolId) throw invalid();
  const passwordHash = await hashPassword(password);

  await withTenant(schoolId, async (tx) => {
    const found = await repo.findPasswordToken(tx, sha256(token));
    if (!found || found.user.status === 'DISABLED') throw invalid();
    const { count } = await repo.consumePasswordToken(tx, found.id);
    if (!count) throw invalid();
    await repo.updateUser(tx, schoolId, found.userId, { passwordHash, status: 'ACTIVE', failedLoginCount: 0, lockedUntil: null });
    await repo.revokeSessions(tx, schoolId, { userId: found.userId });
    await record(tx, actorOf(found.user, client.ip), { action: 'auth.password_set', entityType: 'user', entityId: found.userId });
  });
}

export async function mfaSetup(auth, { password }) {
  const user = await requireOwnPassword(auth, password);
  if (user.mfaEnabled) throw conflict('Two step verification is already on');
  const secret = new Secret({ size: 20 }).base32;
  await withTenant(auth.schoolId, (tx) => repo.updateUser(tx, auth.schoolId, auth.userId, { mfaSecretEnc: encrypt(secret) }));
  return { secret, otpauthUrl: totpFor(user, secret).toString() };
}

export async function mfaEnable(auth, { code }) {
  return withTenant(auth.schoolId, async (tx) => {
    const user = await repo.findUserById(tx, auth.schoolId, auth.userId);
    if (user.mfaEnabled || !user.mfaSecretEnc) throw conflict('Start two step verification setup first');
    const step = totpStep(user, code);
    if (step === null) throw badRequest('That code is not valid. Check the time on your phone and try again.');
    const recoveryCodes = Array.from({ length: 8 }, () => randomToken(8).toLowerCase());
    await repo.updateUser(tx, auth.schoolId, auth.userId, {
      mfaEnabled: true,
      mfaLastStep: step,
      mfaRecoveryHashes: recoveryCodes.map((c) => sha256(c)),
    });
    await record(tx, auth, { action: 'auth.mfa_enabled', entityType: 'user', entityId: auth.userId });
    return { recoveryCodes };
  });
}

export async function mfaDisable(auth, { password }) {
  await requireOwnPassword(auth, password);
  await withTenant(auth.schoolId, async (tx) => {
    await repo.updateUser(tx, auth.schoolId, auth.userId, { mfaEnabled: false, mfaSecretEnc: null, mfaLastStep: null, mfaRecoveryHashes: [] });
    await record(tx, auth, { action: 'auth.mfa_disabled', entityType: 'user', entityId: auth.userId });
  });
}
