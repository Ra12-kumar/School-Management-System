// What the signed in person teaches this year, and who is on a section's roll.
export const assignmentsOf = (tx, auth) =>
  tx.teacherAssignment.findMany({
    where: { schoolId: auth.schoolId, teacher: { userId: auth.userId }, academicYear: { isCurrent: true } },
    select: { sectionId: true, subjectId: true, isClassTeacher: true, academicYearId: true },
  });

export const sectionName = (section) => `${section.schoolClass.name} ${section.name}`;

export const sectionsWithClass = (tx, schoolId, where = {}) =>
  tx.section.findMany({
    where: { schoolId, ...where },
    include: { schoolClass: { select: { name: true, sortOrder: true } } },
    orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { schoolClass: { name: 'asc' } }, { name: 'asc' }],
  });

export const roll = (tx, schoolId, sectionId, academicYearId) =>
  tx.enrollment
    .findMany({
      where: { schoolId, sectionId, academicYearId, status: 'ENROLLED', student: { status: 'ACTIVE' } },
      include: { student: { select: { id: true, fullName: true, studentCode: true, admissionDate: true } } },
      orderBy: { rollNo: 'asc' },
    })
    .then((rows) => rows.map((e) => ({ ...e.student, rollNo: e.rollNo })));
