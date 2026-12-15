const include = { schoolClass: { select: { name: true } }, academicYear: { select: { name: true } } };

const where = (schoolId, { search, status, classId, academicYearId }) => ({
  schoolId,
  ...(status && { status }),
  ...(classId && { classId }),
  ...(academicYearId && { academicYearId }),
  ...(search && {
    OR: [
      { studentName: { contains: search, mode: 'insensitive' } },
      { applicationNo: { contains: search, mode: 'insensitive' } },
      { parentPhone: { contains: search } },
    ],
  }),
});

export async function list(tx, schoolId, { page, pageSize, ...filters }) {
  const w = where(schoolId, filters);
  const items = await tx.admission.findMany({ where: w, include, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize });
  return { items, total: await tx.admission.count({ where: w }), page, pageSize };
}
export const all = (tx, schoolId, filters) => tx.admission.findMany({ where: where(schoolId, filters), include, orderBy: { createdAt: 'desc' }, take: 10_000 });
export const find = (tx, schoolId, id) =>
  tx.admission.findUnique({
    where: { schoolId_id: { schoolId, id } },
    include: { ...include, admissionEvents: { orderBy: { createdAt: 'asc' } }, documents: { orderBy: { createdAt: 'asc' } } },
  });
export const addEvent = (tx, auth, admissionId, status, note) =>
  tx.admissionEvent.create({ data: { schoolId: auth.schoolId, admissionId, status, note, actorName: auth.fullName } });
