import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authorize.js';
import { upload } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as controller from './students.controller.js';
import { STUDENTS } from './students.permissions.js';
import * as v from './students.validation.js';

const manage = requirePermission(STUDENTS.manage);
const params = uuidParam;

// Reads are filtered per user inside the service. Writes need students.manage.
export const studentRoutes = Router();
studentRoutes.get('/', validate({ query: v.listQuery }), controller.list);
studentRoutes.get('/export', validate({ query: v.exportQuery }), controller.exportList);
studentRoutes.post('/promote', manage, validate({ body: v.promote }), controller.promote);
studentRoutes.post('/roll-numbers', manage, validate({ body: z.object({ sectionId: z.uuid(), academicYearId: z.uuid() }) }), controller.renumber);
studentRoutes.get('/:id', validate({ params }), controller.profile);
studentRoutes.patch('/:id', manage, validate({ params, body: v.updateStudent }), controller.update);
studentRoutes.put('/:id/guardians', manage, validate({ params, body: v.guardian }), controller.saveGuardian);
studentRoutes.put('/:id/placement', manage, validate({ params, body: v.placement }), controller.place);
studentRoutes.post('/:id/leave', manage, validate({ params, body: v.leave }), controller.leave);
studentRoutes.post('/:id/documents', manage, validate({ params, query: v.documentQuery }), upload(), controller.addDocument('studentId'));

export const documentRoutes = Router();
documentRoutes.post('/admissions/:id', requirePermission('admissions.manage'), validate({ params, query: v.documentQuery }), upload(), controller.addDocument('admissionId'));
documentRoutes.get('/:id', validate({ params }), controller.downloadDocument);
documentRoutes.post('/:id/verify', validate({ params }), controller.verifyDocument);
documentRoutes.delete('/:id', validate({ params }), controller.removeDocument);
