import { Router } from 'express';
import { withTenant } from '../../db/index.js';

// Each block is returned only to the person it belongs to.
export const portalRoutes = Router();

portalRoutes.get('/', async (req, res) => {
  const { schoolId, userId, permissions, roles } = req.auth;
  res.json(
    await withTenant(schoolId, async (tx) => {
      const out = {};
      const select = { id: true, fullName: true, studentCode: true };
      if (permissions.has('self.read')) out.student = await tx.student.findFirst({ where: { schoolId, userId }, select });
      if (permissions.has('children.read')) {
        out.children = await tx.student.findMany({
          where: { schoolId, parentStudentLinks: { some: { parent: { userId } } } },
          select,
          orderBy: { fullName: 'asc' },
        });
      }
      if (roles.includes('teacher')) {
        out.assignments = await tx.teacherAssignment.findMany({
          where: { schoolId, teacher: { userId }, academicYear: { isCurrent: true } },
          select: {
            id: true, isClassTeacher: true, sectionId: true, subjectId: true, academicYearId: true,
            section: { select: { name: true, classId: true, schoolClass: { select: { name: true } } } },
            subject: { select: { name: true } },
          },
        });
      }
      return out;
    }),
  );
});
