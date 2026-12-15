import { badRequest, conflict } from '../../utils/errors.js';

// Locking the section row makes the capacity and roll number checks safe under concurrency.
export async function lockSection(tx, schoolId, sectionId) {
  await tx.$queryRaw`SELECT id FROM sections WHERE id = ${sectionId}::uuid AND school_id = ${schoolId}::uuid FOR UPDATE`;
}

export async function nextRollNo(tx, schoolId, academicYearId, sectionId, excludingStudent) {
  const { _max } = await tx.enrollment.aggregate({
    where: { schoolId, academicYearId, sectionId, ...(excludingStudent && { studentId: { not: excludingStudent } }) },
    _max: { rollNo: true },
  });
  return (_max.rollNo ?? 0) + 1;
}

// One enrollment per student per year. Earlier years are never touched.
export async function placeStudent(tx, auth, { studentId, academicYearId, section, rollNo }) {
  const { schoolId } = auth;
  await lockSection(tx, schoolId, section.id);
  const taken = await tx.enrollment.count({
    where: { schoolId, academicYearId, sectionId: section.id, status: 'ENROLLED', studentId: { not: studentId } },
  });
  if (taken >= section.capacity) throw conflict(`Section ${section.name} is full (capacity ${section.capacity})`);

  const roll = rollNo ?? (await nextRollNo(tx, schoolId, academicYearId, section.id, studentId));
  const clash = await tx.enrollment.findFirst({
    where: { schoolId, academicYearId, sectionId: section.id, rollNo: roll, studentId: { not: studentId } },
  });
  if (clash) throw badRequest(`Roll number ${roll} is already in use in this section`);

  const data = { classId: section.classId, sectionId: section.id, rollNo: roll, status: 'ENROLLED' };
  return tx.enrollment.upsert({
    where: { schoolId_studentId_academicYearId: { schoolId, studentId, academicYearId } },
    create: { ...data, schoolId, studentId, academicYearId },
    update: data,
  });
}
