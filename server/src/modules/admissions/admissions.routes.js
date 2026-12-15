import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './admissions.controller.js';
import { ADMISSIONS } from './admissions.permissions.js';
import * as v from './admissions.validation.js';

export const admissionRoutes = Router();
admissionRoutes.use(requirePermission(ADMISSIONS.manage));
admissionRoutes.get('/', validate({ query: v.listQuery }), controller.list);
admissionRoutes.get('/export', validate({ query: v.exportQuery }), controller.exportList);
admissionRoutes.post('/', validate({ body: v.createAdmission }), controller.create);
admissionRoutes.get('/:id', validate({ params: uuidParam }), controller.get);
admissionRoutes.patch('/:id', validate({ params: uuidParam, body: v.updateAdmission }), controller.update);
admissionRoutes.post('/:id/status', validate({ params: uuidParam, body: v.transition }), controller.transition);
admissionRoutes.post('/:id/enroll', validate({ params: uuidParam, body: v.enroll }), controller.enroll);
