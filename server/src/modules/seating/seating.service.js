import { withTenant } from '../../db/index.js';
import { isoDate } from '../../utils/dates.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { drawTable, pdfBuffer } from '../../utils/export.js';
import { record } from '../audit/audit.service.js';
import { roll, sectionName, sectionsWithClass } from '../common/teaching.js';
import { arrange, capacityOf, requiredBenches } from './seating.engine.js';

const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });

export const rooms = (auth) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: (
      await tx.classroom.findMany({
        where: { schoolId: auth.schoolId, isAvailable: true },
        include: { location: { select: { name: true } } },
        orderBy: { name: 'asc' },
      })
    ).map((r) => ({ id: r.id, name: r.name, campus: r.location?.name ?? null, benches: r.benchCount, studentsPerBench: r.studentsPerBench })),
  }));

async function findPlan(tx, schoolId, id) {
  const plan = await tx.seatingPlan.findUnique({
    ...key(schoolId, id),
    include: {
      exam: { select: { name: true, academicYearId: true } },
      rooms: { include: { classroom: true }, orderBy: { position: 'asc' } },
      seats: { include: { student: { select: { fullName: true, studentCode: true } } } },
    },
  });
  if (!plan) throw notFound('Seating plan');
  return plan;
}

// Section and roll number for the seated students, for charts.
async function labels(tx, schoolId, plan) {
  const enrolments = await tx.enrollment.findMany({
    where: { schoolId, academicYearId: plan.exam.academicYearId, studentId: { in: plan.seats.map((s) => s.studentId) } },
    include: { section: { include: { schoolClass: true } } },
  });
  return new Map(enrolments.map((e) => [e.studentId, { sectionId: e.sectionId, section: sectionName(e.section), rollNo: e.rollNo }]));
}

async function present(tx, schoolId, plan) {
  const info = await labels(tx, schoolId, plan);
  const { exam, rooms: planRooms, seats, ...rest } = plan;
  return {
    ...rest,
    examName: exam.name,
    students: seats.length,
    requiredBenches: requiredBenches(seats.length, plan.perBench),
    rooms: planRooms.map(({ classroom }) => {
      const perBench = Math.min(plan.perBench, classroom.studentsPerBench);
      return {
        classroomId: classroom.id,
        name: classroom.name,
        benchCount: classroom.benchCount,
        benchesPerRow: classroom.benchesPerRow,
        perBench,
        seats: seats
          .filter((s) => s.classroomId === classroom.id)
          .map((s) => ({
            studentId: s.studentId, benchNo: s.benchNo, seatNo: s.seatNo,
            name: s.student.fullName, studentCode: s.student.studentCode, ...info.get(s.studentId),
          })),
      };
    }),
  };
}

export const list = (auth, { examId }) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: await tx.seatingPlan.findMany({
      where: { schoolId: auth.schoolId, ...(examId && { examId }) },
      include: { exam: { select: { name: true } }, _count: { select: { seats: true, rooms: true } } },
      orderBy: { date: 'asc' },
    }),
  }));

export const get = (auth, id) => withTenant(auth.schoolId, async (tx) => present(tx, auth.schoolId, await findPlan(tx, auth.schoolId, id)));

export const generate = (auth, { examId, date, classroomIds, sectionIds, strategy, perBench, sectionOrder }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    // One plan at a time per school, so two generations cannot take the same room.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`seating:${schoolId}`}))`;
    const exam = await tx.examination.findUnique({ ...key(schoolId, examId), include: { subjects: { where: { date } } } });
    if (!exam) throw notFound('Examination');
    if (!exam.subjects.length) throw badRequest('This examination has no paper on that date');

    const existing = await tx.seatingPlan.findUnique({ where: { schoolId_examId_date: { schoolId, examId, date } } });
    if (existing?.publishedAt) throw conflict('The plan for this date is published. Withdraw it before generating again.');

    const found = await tx.classroom.findMany({ where: { schoolId, id: { in: classroomIds }, isAvailable: true } });
    if (found.length !== classroomIds.length) throw badRequest('A chosen room does not exist or is not available');
    const taken = await tx.examRoom.findFirst({
      where: { schoolId, classroomId: { in: classroomIds }, plan: { date, examId: { not: examId } } },
      include: { classroom: true, plan: { include: { exam: true } } },
    });
    if (taken) throw conflict(`Room ${taken.classroom.name} is already used by ${taken.plan.exam.name} that day`);

    const sections = await sectionsWithClass(tx, schoolId, {
      classId: { in: exam.subjects.map((p) => p.classId) },
      ...(sectionIds && { id: { in: sectionIds } }),
    });
    const students = [];
    for (const section of sections) {
      for (const s of await roll(tx, schoolId, section.id, exam.academicYearId)) {
        students.push({ id: s.id, rollNo: s.rollNo, sectionId: section.id, classOrder: section.schoolClass.sortOrder });
      }
    }
    if (!students.length) throw badRequest('No students are enrolled in the classes sitting that day');

    const elsewhere = await tx.seatAssignment.count({
      where: { schoolId, studentId: { in: students.map((s) => s.id) }, plan: { date, examId: { not: examId } } },
    });
    if (elsewhere) throw conflict(`${elsewhere} of these students are already seated for another examination that day`);

    const roomList = classroomIds.map((cid) => {
      const room = found.find((r) => r.id === cid);
      return { classroomId: cid, benches: room.benchCount, perBench: Math.min(perBench, room.studentsPerBench) };
    });
    const seats = arrange(students, roomList, strategy, sectionOrder);
    if (!seats) {
      throw badRequest(
        `Not enough seats: ${students.length} students need ${requiredBenches(students.length, perBench)} benches of ${perBench}, ` +
          `and the chosen rooms hold ${capacityOf(roomList)} students${strategy === 'SECTION_WISE' ? ' when each section starts a new bench' : ''}.`,
      );
    }

    if (existing) await tx.seatingPlan.delete({ where: { id: existing.id } });
    const plan = await tx.seatingPlan.create({ data: { schoolId, examId, date, strategy, perBench } });
    await tx.examRoom.createMany({ data: classroomIds.map((classroomId, position) => ({ schoolId, planId: plan.id, classroomId, position })) });
    await tx.seatAssignment.createMany({ data: seats.map((s) => ({ ...s, schoolId, planId: plan.id })) });
    await record(tx, auth, {
      action: 'seating.generated', entityType: 'seating_plan', entityId: plan.id,
      metadata: { date: isoDate(date), strategy, students: seats.length, rooms: classroomIds.length },
    });
    return present(tx, schoolId, await findPlan(tx, schoolId, plan.id));
  });

async function lockPlan(tx, schoolId, id) {
  await tx.$queryRaw`SELECT id FROM exam_seating_plans WHERE id = ${id}::uuid AND school_id = ${schoolId}::uuid FOR UPDATE`;
  return findPlan(tx, schoolId, id);
}

// Moving onto an occupied seat swaps the two students.
export const move = (auth, id, { studentId, classroomId, benchNo, seatNo }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const plan = await lockPlan(tx, schoolId, id);
    if (plan.publishedAt) throw conflict('Withdraw the plan before moving students');
    const room = plan.rooms.find((r) => r.classroomId === classroomId)?.classroom;
    if (!room || benchNo > room.benchCount || seatNo > Math.min(plan.perBench, room.studentsPerBench)) {
      throw badRequest('That seat does not exist in this plan');
    }
    const mover = plan.seats.find((s) => s.studentId === studentId);
    if (!mover) throw notFound('Student in this plan');
    const other = plan.seats.find((s) => s.classroomId === classroomId && s.benchNo === benchNo && s.seatNo === seatNo);
    if (other?.studentId === studentId) return present(tx, schoolId, plan);

    // Both rows are removed first so the unique seat rule holds at every step.
    await tx.seatAssignment.deleteMany({ where: { schoolId, id: { in: [mover.id, other?.id].filter(Boolean) } } });
    await tx.seatAssignment.create({ data: { schoolId, planId: id, studentId, classroomId, benchNo, seatNo } });
    if (other) {
      await tx.seatAssignment.create({
        data: { schoolId, planId: id, studentId: other.studentId, classroomId: mover.classroomId, benchNo: mover.benchNo, seatNo: mover.seatNo },
      });
    }
    await record(tx, auth, { action: 'seating.moved', entityType: 'seating_plan', entityId: id, metadata: { studentId, swappedWith: other?.studentId ?? null } });
    return present(tx, schoolId, await findPlan(tx, schoolId, id));
  });

export const setPublished = (auth, id, published) =>
  withTenant(auth.schoolId, async (tx) => {
    await lockPlan(tx, auth.schoolId, id);
    await tx.seatingPlan.update({ where: { id }, data: { publishedAt: published ? new Date() : null } });
    await record(tx, auth, { action: published ? 'seating.published' : 'seating.withdrawn', entityType: 'seating_plan', entityId: id });
  });

export const remove = (auth, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const plan = await lockPlan(tx, auth.schoolId, id);
    if (plan.publishedAt) throw conflict('Withdraw the plan before deleting it');
    await tx.seatingPlan.delete({ where: { id } });
    await record(tx, auth, { action: 'seating.deleted', entityType: 'seating_plan', entityId: id });
  });

export async function pdf(auth, id) {
  const plan = await get(auth, id);
  const body = await pdfBuffer((doc) => {
    plan.rooms.forEach((room, index) => {
      if (index) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(14).text(`${plan.examName}: room ${room.name}`);
      doc.font('Helvetica').fontSize(10).text(`${isoDate(plan.date)}, ${room.seats.length} students`).moveDown();
      drawTable(doc, [
        { header: 'Bench', width: 8, value: (s) => s.benchNo },
        { header: 'Seat', width: 8, value: (s) => s.seatNo },
        { header: 'Student', width: 34, value: (s) => s.name },
        { header: 'Student ID', width: 18, value: (s) => s.studentCode },
        { header: 'Section', width: 18, value: (s) => s.section },
        { header: 'Roll', width: 8, value: (s) => s.rollNo },
        { header: 'Signature', width: 20, value: () => '' },
      ], [...room.seats].sort((a, b) => a.benchNo - b.benchNo || a.seatNo - b.seatNo));
    });
  });
  return { body, mimeType: 'application/pdf', fileName: `seating-${isoDate(plan.date)}.pdf` };
}
