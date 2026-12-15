import { Router } from 'express';
import { requirePermission } from '../../middleware/authorize.js';
import { sendFile, upload } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import * as service from './classEnrolment.service.js';
import * as v from './classEnrolment.validation.js';

// Holding students.read is not enough: the service also requires a class teacher assignment.
export const classEnrolmentRoutes = Router();
const teacher = requirePermission('students.read');
const params = validate({ params: uuidParam });

classEnrolmentRoutes.get('/classes', teacher, async (req, res) => {
  res.json(await service.myClasses(req.auth));
});
classEnrolmentRoutes.post('/students', teacher, validate({ body: v.enrolStudent }), async (req, res) => {
  res.status(201).json(await service.enrol(req.auth, req.valid.body));
});
// Reads are decided per student in the service, so that families are included. Uploading also
// needs students.read, so that the file is not even read for anyone else.
classEnrolmentRoutes.get('/students/:id/details', params, async (req, res) => {
  res.json(await service.details(req.auth, req.valid.params.id));
});
classEnrolmentRoutes.get('/students/:id/photo', params, async (req, res) => {
  sendFile(res, await service.photo(req.auth, req.valid.params.id));
});
classEnrolmentRoutes.put('/students/:id/photo', teacher, params, upload({ images: true }), async (req, res) => {
  await service.addPhoto(req.auth, req.valid.params.id, req.upload);
  res.status(204).end();
});
