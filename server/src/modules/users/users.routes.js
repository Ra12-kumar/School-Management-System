import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './users.controller.js';
import { USERS } from './users.permissions.js';
import { createUser, listQuery, updateUser } from './users.validation.js';

export const userRoutes = Router();
userRoutes.get('/', requirePermission(USERS.read), validate({ query: listQuery }), controller.list);
userRoutes.get('/:id', requirePermission(USERS.read), validate({ params: uuidParam }), controller.get);
userRoutes.post('/', requirePermission(USERS.manage), validate({ body: createUser }), controller.create);
userRoutes.patch('/:id', requirePermission(USERS.manage), validate({ params: uuidParam, body: updateUser }), controller.update);
userRoutes.post('/:id/password-link', requirePermission(USERS.manage), validate({ params: uuidParam }), controller.passwordLink);
