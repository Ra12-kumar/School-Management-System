// Which students a signed in user may see. Holding a permission is not enough on its own.
import { forbidden, notFound } from '../../utils/errors.js';

export async function studentScope(tx, auth) {
  const { schoolId, userId, permissions, roles } = auth;
  if (permissions.has('students.manage')) return {};
  const any = [];
  if (permissions.has('students.read')) {
    // A teacher sees the sections assigned to them this year. Office roles with this permission see everyone.
    if (!roles.includes('teacher')) return {};
    const assigned = await tx.teacherAssignment.findMany({
      where: { schoolId, teacher: { userId }, academicYear: { isCurrent: true } },
      select: { sectionId: true, academicYearId: true },
    });
    for (const a of assigned) {
      any.push({ enrollments: { some: { sectionId: a.sectionId, academicYearId: a.academicYearId, status: 'ENROLLED' } } });
    }
  }
  if (permissions.has('self.read')) any.push({ userId });
  if (permissions.has('children.read')) any.push({ parentStudentLinks: { some: { parent: { userId } } } });
  return any.length ? { OR: any } : { id: { in: [] } };
}

// Out of scope answers the same as missing.
export async function visibleStudent(tx, auth, id, args = {}) {
  const student = await tx.student.findFirst({ where: { AND: [{ schoolId: auth.schoolId, id }, await studentScope(tx, auth)] }, ...args });
  if (!student) throw notFound('Student');
  return student;
}

export function requireStudentAccess(auth) {
  const keys = ['students.read', 'students.manage', 'self.read', 'children.read'];
  if (!keys.some((k) => auth.permissions.has(k))) throw forbidden();
}
