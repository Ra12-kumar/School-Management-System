import { Router } from 'express';
import { z } from 'zod';
import { crudRouter } from '../common/crud.js';
import { patch } from '../common/schemas.js';
import { ACADEMICS } from './academics.permissions.js';
import { prepareYear } from './academics.service.js';
import * as v from './academics.validation.js';

const classFilter = { classId: z.uuid().optional() };
const className = { schoolClass: { select: { name: true } } };

export const academicRoutes = Router();

academicRoutes.use('/years', crudRouter({
  model: 'academicYear', entity: 'academic_year', label: 'Academic year', ...ACADEMICS, cache: true,
  create: v.year, update: patch(v.yearFields), prepare: prepareYear, orderBy: { startDate: 'desc' },
}));
academicRoutes.use('/classes', crudRouter({
  model: 'schoolClass', entity: 'class', label: 'Class', ...ACADEMICS, cache: true,
  create: v.schoolClass, update: patch(v.schoolClass), search: ['name'], orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
}));
academicRoutes.use('/sections', crudRouter({
  model: 'section', entity: 'section', label: 'Section', ...ACADEMICS, cache: true,
  create: v.section, update: patch(v.section.omit({ classId: true })), filters: classFilter, include: className,
  orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { schoolClass: { name: 'asc' } }, { name: 'asc' }],
}));
academicRoutes.use('/subjects', crudRouter({
  model: 'subject', entity: 'subject', label: 'Subject', ...ACADEMICS, cache: true,
  create: v.subject, update: patch(v.subject), search: ['name', 'code'], orderBy: { name: 'asc' },
}));
academicRoutes.use('/class-subjects', crudRouter({
  model: 'classSubject', entity: 'class_subject', label: 'Class subject', ...ACADEMICS, cache: true,
  create: v.classSubject, filters: classFilter, include: { ...className, subject: { select: { name: true, code: true } } },
  orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { subject: { name: 'asc' } }],
}));
