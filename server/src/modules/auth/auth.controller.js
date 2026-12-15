import { providers } from '../notifications/providers.js';
import { isProduction } from '../../config/env.js';
import * as service from './auth.service.js';

const COOKIE = 'refresh_token';
const cookieOptions = { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/api/v1/auth' };
const clientOf = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

function sendTokens(res, { accessToken, refreshToken, refreshExpiresAt }, status = 200) {
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, expires: refreshExpiresAt });
  res.status(status).json({ accessToken });
}

export async function register(req, res) {
  sendTokens(res, await service.registerSchool(req.valid.body, clientOf(req)), 201);
}
export async function login(req, res) {
  sendTokens(res, await service.login(req.valid.body, clientOf(req)));
}
export async function refresh(req, res) {
  try {
    sendTokens(res, await service.refresh(req.cookies?.[COOKIE], clientOf(req)));
  } catch (err) {
    if (err.status === 401) res.clearCookie(COOKIE, cookieOptions);
    throw err;
  }
}
export async function logout(req, res) {
  await service.logout(req.cookies?.[COOKIE]);
  res.clearCookie(COOKIE, cookieOptions).status(204).end();
}
export async function logoutAll(req, res) {
  await service.logoutAll(req.auth);
  res.clearCookie(COOKIE, cookieOptions).status(204).end();
}
export async function me(req, res) {
  const { userId, fullName, email, roles, permissions, school, mfaEnabled } = req.auth;
  res.json({ id: userId, fullName, email, roles, permissions: [...permissions], school, mfaEnabled });
}
export async function sessions(req, res) {
  res.json({ items: await service.sessions(req.auth) });
}
export async function revokeSession(req, res) {
  await service.revokeSession(req.auth, req.valid.params.id);
  res.status(204).end();
}
export async function changePassword(req, res) {
  await service.changePassword(req.auth, req.valid.body);
  res.status(204).end();
}
export async function forgotPassword(req, res) {
  await service.forgotPassword(req.valid.body);
  // Same answer whether or not the account exists.
  res.status(202).json({ emailDeliveryConfigured: providers.EMAIL.configured() });
}
export async function setPassword(req, res) {
  await service.setPassword(req.valid.body, clientOf(req));
  res.status(204).end();
}
export async function mfaSetup(req, res) {
  res.json(await service.mfaSetup(req.auth, req.valid.body));
}
export async function mfaEnable(req, res) {
  res.json(await service.mfaEnable(req.auth, req.valid.body));
}
export async function mfaDisable(req, res) {
  await service.mfaDisable(req.auth, req.valid.body);
  res.status(204).end();
}
