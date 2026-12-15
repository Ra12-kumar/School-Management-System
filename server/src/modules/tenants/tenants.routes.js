import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './tenants.controller.js';
import { SCHOOL } from './tenants.permissions.js';
import { updateSchool } from './tenants.validation.js';

// There is no school id in any path: the school is always the caller's own.
export const schoolRoutes = Router();
schoolRoutes.get('/', requirePermission(SCHOOL.read), controller.getProfile);
schoolRoutes.patch('/', requirePermission(SCHOOL.update), validate({ body: updateSchool }), controller.updateProfile);
schoolRoutes.get('/overview', requirePermission(SCHOOL.usersRead), controller.overview);
