import { Router } from 'express';
import { z } from 'zod';
import { crudRouter } from '../common/crud.js';
import { patch } from '../common/schemas.js';
import { LOCATIONS } from './locations.permissions.js';
import { rebuildSeats } from './locations.service.js';
import { classroom, location } from './locations.validation.js';

export const locationRoutes = Router();

locationRoutes.use('/campuses', crudRouter({
  model: 'schoolLocation', entity: 'location', label: 'Campus', ...LOCATIONS,
  create: location, update: patch(location), search: ['name'], orderBy: { name: 'asc' },
}));

locationRoutes.use('/classrooms', crudRouter({
  model: 'classroom', entity: 'classroom', label: 'Classroom', ...LOCATIONS,
  create: classroom, update: patch(classroom), search: ['name', 'roomNumber'], orderBy: [{ roomNumber: 'asc' }],
  filters: { locationId: z.uuid().optional() },
  include: { location: { select: { name: true } } },
  present: (r) => ({ ...r, capacity: r.benchCount * r.studentsPerBench }),
  afterWrite: rebuildSeats,
}));
