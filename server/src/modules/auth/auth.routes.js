import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { requireClientHeader } from '../../middleware/security.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './auth.controller.js';
import * as schema from './auth.validation.js';

// Trimmed as the schema trims it, so that padding cannot start a fresh allowance.
const part = (value) => String(value).trim().toLowerCase();
const account = (req) => `${part(req.body?.schoolCode)}:${part(req.body?.email)}`;
const self = (req) => req.auth.userId;

export const authRoutes = Router();

authRoutes.post('/register-school', rateLimit('register'), validate({ body: schema.register }), controller.register);
authRoutes.post('/login', rateLimit('loginIp'), rateLimit('loginAccount', account), validate({ body: schema.login }), controller.login);
authRoutes.post('/refresh', requireClientHeader, controller.refresh);
authRoutes.post('/logout', requireClientHeader, controller.logout);
authRoutes.post('/forgot-password', rateLimit('recovery'), validate({ body: schema.forgotPassword }), controller.forgotPassword);
authRoutes.post('/set-password', rateLimit('recovery'), validate({ body: schema.setPassword }), controller.setPassword);

authRoutes.use(authenticate);
authRoutes.get('/me', controller.me);
authRoutes.get('/sessions', controller.sessions);
authRoutes.delete('/sessions/:id', validate({ params: uuidParam }), controller.revokeSession);
authRoutes.post('/logout-all', controller.logoutAll);
authRoutes.post('/change-password', rateLimit('sensitive', self), validate({ body: schema.changePassword }), controller.changePassword);
authRoutes.post('/mfa/setup', rateLimit('sensitive', self), validate({ body: schema.confirmPassword }), controller.mfaSetup);
authRoutes.post('/mfa/enable', rateLimit('sensitive', self), validate({ body: schema.mfaCode }), controller.mfaEnable);
authRoutes.post('/mfa/disable', rateLimit('sensitive', self), validate({ body: schema.confirmPassword }), controller.mfaDisable);
