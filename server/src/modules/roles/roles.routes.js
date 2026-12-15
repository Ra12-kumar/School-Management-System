import { Router } from 'express';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './roles.controller.js';
import { ROLES } from './roles.permissions.js';
import { createRole, updateRole } from './roles.validation.js';

export const roleRoutes = Router();
// Holders of users.manage need the role list in order to assign roles.
roleRoutes.get('/', requireAnyPermission(ROLES.read, ROLES.assign), controller.list);
roleRoutes.get('/permissions', requirePermission(ROLES.read), controller.permissions);
roleRoutes.post('/', requirePermission(ROLES.manage), validate({ body: createRole }), controller.create);
roleRoutes.patch('/:id', requirePermission(ROLES.manage), validate({ params: uuidParam, body: updateRole }), controller.update);
roleRoutes.delete('/:id', requirePermission(ROLES.manage), validate({ params: uuidParam }), controller.remove);
