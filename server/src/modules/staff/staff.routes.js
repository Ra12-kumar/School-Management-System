import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authorize.js';
import { sendFile, upload } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { uuidParam } from '../../utils/validation.js';
import { crudRouter } from '../common/crud.js';
import { patch } from '../common/schemas.js';
import { STAFF } from './staff.permissions.js';
import * as service from './staff.service.js';
import * as v from './staff.validation.js';

// Listing, editing and deleting use the shared base. Creation and photographs are specific.
function peopleRouter(kind, createSchema, updateSchema, extraSearch, extra = {}) {
  const { model, label } = service.KINDS[kind];
  const router = Router();
  router.post('/', requirePermission(STAFF.manage), validate({ body: createSchema }), async (req, res) => {
    res.status(201).json(await service.create(req.auth, kind, req.valid.body));
  });
  router.post('/:id/account', requirePermission(STAFF.manage), validate({ params: uuidParam }), async (req, res) => {
    res.status(201).json(await service.createAccountFor(req.auth, kind, req.valid.params.id));
  });
  router.put('/:id/photo', requirePermission(STAFF.manage), validate({ params: uuidParam }), upload({ images: true }), async (req, res) => {
    await service.setPhoto(req.auth, kind, req.valid.params.id, req.upload);
    res.status(204).end();
  });
  router.get('/:id/photo', requirePermission(STAFF.read), validate({ params: uuidParam }), async (req, res) => {
    sendFile(res, await service.getPhoto(req.auth, kind, req.valid.params.id));
  });
  router.use(crudRouter({
    model, entity: kind, label, ...STAFF,
    update: updateSchema, search: ['fullName', 'employeeId', 'email', ...extraSearch], orderBy: { fullName: 'asc' },
    filters: { status: z.enum(['ACTIVE', 'ON_LEAVE', 'LEFT']).optional(), ...extra.filters },
    include: extra.include,
    filterWhere: extra.filterWhere,
    prepare: async (tx, auth, data) => {
      await service.checkSpecialization(tx, auth, data);
      return { ...data, employeeId: data.employeeId || undefined };
    },
  }));
  return router;
}

export const teacherRoutes = peopleRouter('teacher', v.createTeacher, patch(v.teacher), [], {
  filters: { specializationId: z.uuid().optional() },
  include: {
    specialization: { select: { name: true } },
    extraSubjects: { select: { subjectId: true, subject: { select: { name: true } } }, orderBy: { subject: { name: 'asc' } } },
    // The sections this teacher is class teacher of in the current year.
    teacherAssignments: {
      where: { isClassTeacher: true, academicYear: { isCurrent: true } },
      select: { section: { select: { name: true, schoolClass: { select: { name: true } } } } },
    },
  },
  // The subject filter finds everyone who can teach it, not only specialists.
  filterWhere: ({ specializationId, ...rest }) => ({
    ...rest,
    ...(specializationId && { AND: [{ OR: [{ specializationId }, { extraSubjects: { some: { subjectId: specializationId } } }] }] }),
  }),
});
teacherRoutes.put('/:id/subjects', requirePermission(STAFF.manage), validate({ params: uuidParam, body: v.teacherSubjects }), async (req, res) => {
  await service.setSubjects(req.auth, req.valid.params.id, req.valid.body.subjectIds);
  res.status(204).end();
});
export const staffRoutes = peopleRouter('staff', v.createStaff, patch(v.staffMember), ['designation']);
export const assignmentRoutes = crudRouter({
  model: 'teacherAssignment', entity: 'teacher_assignment', label: 'Assignment', ...STAFF,
  create: v.assignment, prepare: service.checkAssignment,
  filters: { teacherId: z.uuid().optional(), sectionId: z.uuid().optional(), academicYearId: z.uuid().optional() },
  include: {
    teacher: { select: { fullName: true } },
    academicYear: { select: { name: true } },
    section: { select: { name: true, schoolClass: { select: { name: true } } } },
    subject: { select: { name: true } },
  },
});
