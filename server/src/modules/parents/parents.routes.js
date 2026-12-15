import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './parents.controller.js';
import { PARENTS } from './parents.permissions.js';
import * as v from './parents.validation.js';

const manage = requirePermission(PARENTS.manage);
const own = requirePermission(PARENTS.own);

export const parentRoutes = Router();
parentRoutes.get('/me/preferences', own, controller.ownPreferences);
parentRoutes.put('/me/preferences', own, validate({ body: v.preferences }), controller.savePreferences);
parentRoutes.get('/', manage, validate({ query: v.listQuery }), controller.list);
parentRoutes.post('/', manage, validate({ body: v.createParent }), controller.create);
parentRoutes.put('/:id/children', manage, validate({ params: uuidParam, body: v.links }), controller.setLinks);
