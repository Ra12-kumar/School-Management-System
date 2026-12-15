const listInclude = {
  enrollments: {
    include: { schoolClass: { select: { name: true } }, section: { select: { name: true } }, academicYear: { select: { name: true, isCurrent: true, startDate: true } } },
    orderBy: { academicYear: { startDate: 'desc' } },
  },
};

export function where(schoolId, scope, { search, classId, sectionId, academicYearId, status }) {
  const enrolled = { ...(classId && { classId }), ...(sectionId && { sectionId }), ...(academicYearId && { academicYearId }) };
  return {
    AND: [
      { schoolId, ...(status && { status }) },
      scope,
      Object.keys(enrolled).length ? { enrollments: { some: enrolled } } : {},
      search
        ? { OR: ['fullName', 'admissionNo', 'studentCode'].map((f) => ({ [f]: { contains: search, mode: 'insensitive' } })) }
        : {},
    ],
  };
}

export const list = (tx, w, skip, take) => tx.student.findMany({ where: w, include: listInclude, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], skip, take });
export const count = (tx, w) => tx.student.count({ where: w });
export const profileInclude = {
  ...listInclude,
  studentGuardians: { orderBy: { relation: 'asc' } },
  documents: { orderBy: { createdAt: 'asc' } },
  parentStudentLinks: { include: { parent: { include: { user: { select: { fullName: true, email: true, status: true } } } } } },
};
