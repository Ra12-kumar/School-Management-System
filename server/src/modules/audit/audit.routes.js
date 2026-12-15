import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './audit.controller.js';
import { AUDIT } from './audit.permissions.js';
import { listQuery } from './audit.validation.js';

export const auditRoutes = Router();
auditRoutes.get('/', requirePermission(AUDIT.read), validate({ query: listQuery }), controller.list);
