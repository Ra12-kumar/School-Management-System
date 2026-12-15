// Marks are entered per subject and section, submitted, then published for the whole examination.
// Students and parents see nothing until publication.
import { withTenant } from '../../db/index.js';
import { isoDate, today } from '../../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { drawTable, pdfBuffer } from '../../utils/export.js';
import { record } from '../audit/audit.service.js';
import { assignmentsOf, roll, sectionName, sectionsWithClass } from '../common/teaching.js';
import { notifyStudents } from '../notifications/notify.js';
import { visibleStudent } from '../students/students.access.js';

export const MANAGE = 'exams.manage';
export const ENTER = 'marks.enter';
export const DEFAULT_GRADING = [
  { grade: 'A1', minPercent: 91 }, { grade: 'A2', minPercent: 81 }, { grade: 'B1', minPercent: 71 }, { grade: 'B2', minPercent: 61 },
  { grade: 'C1', minPercent: 51 }, { grade: 'C2', minPercent: 41 }, { grade: 'D', minPercent: 33 }, { grade: 'E', minPercent: 0 },
];

const key = (schoolId, id) => ({ where: { schoolId_id: { schoolId, id } } });
const examInclude = {
  academicYear: { select: { name: true } },
  subjects: {
    include: { schoolClass: { select: { name: true } }, subject: { select: { name: true } }, submissions: { select: { sectionId: true } } },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  },
};

export const gradeFor = (grading, percentage) =>
  [...grading].sort((a, b) => b.minPercent - a.minPercent).find((g) => percentage >= g.minPercent)?.grade ?? '';

async function findExam(tx, schoolId, id) {
  const exam = await tx.examination.findUnique({ ...key(schoolId, id), include: examInclude });
  if (!exam) throw notFound('Examination');
  return exam;
}

function requireUnpublished(exam) {
  if (exam.publishedAt) throw conflict('Results are published. Withdraw them before changing anything.');
}

export const list = (auth) =>
  withTenant(auth.schoolId, async (tx) => ({
    items: await tx.examination.findMany({
      where: { schoolId: auth.schoolId },
      include: { academicYear: { select: { name: true } }, _count: { select: { subjects: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  }));

export const get = (auth, id) => withTenant(auth.schoolId, (tx) => findExam(tx, auth.schoolId, id));

export const create = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (!(await tx.academicYear.findUnique(key(schoolId, data.academicYearId)))) throw badRequest('Unknown academic year');
    const made = await tx.examination.create({ data: { ...data, grading: data.grading ?? DEFAULT_GRADING, schoolId } });
    await record(tx, auth, { action: 'exam.created', entityType: 'examination', entityId: made.id, metadata: { name: made.name } });
    return findExam(tx, schoolId, made.id);
  });

export const addPaper = (auth, examId, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const exam = await findExam(tx, schoolId, examId);
    requireUnpublished(exam);
    const taught = await tx.classSubject.findFirst({ where: { schoolId, classId: data.classId, subjectId: data.subjectId } });
    if (!taught) throw badRequest('This class does not take that subject');
    const clash = await tx.examinationSubject.findFirst({
      where: { schoolId, classId: data.classId, date: data.date, startTime: data.startTime ?? null, exam: { academicYearId: exam.academicYearId } },
    });
    if (clash) throw conflict('This class already has a paper at that date and time');
    await tx.examinationSubject.create({ data: { ...data, schoolId, examId } });
    await record(tx, auth, { action: 'exam.paper_added', entityType: 'examination', entityId: examId, metadata: { date: isoDate(data.date) } });
    return findExam(tx, schoolId, examId);
  });

export const removePaper = (auth, examId, paperId) =>
  withTenant(auth.schoolId, async (tx) => {
    const exam = await findExam(tx, auth.schoolId, examId);
    requireUnpublished(exam);
    if (!exam.subjects.some((p) => p.id === paperId)) throw notFound('Paper');
    if (await tx.examResult.count({ where: { schoolId: auth.schoolId, examSubjectId: paperId } })) {
      throw conflict('Marks have been entered for this paper');
    }
    await tx.examinationSubject.delete({ where: { id: paperId } });
    await record(tx, auth, { action: 'exam.paper_removed', entityType: 'examination', entityId: examId });
  });

/* Mark sheets */

// Every paper and section combination the caller may fill.
export const sheets = (auth, examId) =>
  withTenant(auth.schoolId, async (tx) => {
    const exam = await findExam(tx, auth.schoolId, examId);
    const sections = await sectionsWithClass(tx, auth.schoolId, { classId: { in: exam.subjects.map((p) => p.classId) } });
    const mine = auth.permissions.has(MANAGE) ? null : await assignmentsOf(tx, auth);
    const items = exam.subjects.flatMap((paper) =>
      sections
        .filter((s) => s.classId === paper.classId)
        .filter((s) => !mine || mine.some((a) => a.sectionId === s.id && a.subjectId === paper.subjectId))
        .map((s) => ({
          paperId: paper.id,
          sectionId: s.id,
          sectionName: sectionName(s),
          subjectName: paper.subject.name,
          date: paper.date,
          maxMarks: paper.maxMarks,
          submitted: paper.submissions.some((x) => x.sectionId === s.id),
        })),
    );
    return { exam: { id: exam.id, name: exam.name, publishedAt: exam.publishedAt }, items };
  });

async function openSheet(tx, auth, paperId, sectionId) {
  const { schoolId } = auth;
  const paper = await tx.examinationSubject.findUnique({
    ...key(schoolId, paperId),
    include: { exam: true, subject: { select: { name: true } }, submissions: true },
  });
  const [section] = await sectionsWithClass(tx, schoolId, { id: sectionId });
  if (!paper || !section || section.classId !== paper.classId) throw notFound('Mark sheet');
  if (!auth.permissions.has(MANAGE)) {
    const mine = await assignmentsOf(tx, auth);
    if (!mine.some((a) => a.sectionId === sectionId && a.subjectId === paper.subjectId)) throw notFound('Mark sheet');
  }
  return {
    paper,
    section,
    students: await roll(tx, schoolId, sectionId, paper.exam.academicYearId),
    submitted: paper.submissions.some((s) => s.sectionId === sectionId),
  };
}

export const sheet = (auth, paperId, sectionId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { paper, section, students, submitted } = await openSheet(tx, auth, paperId, sectionId);
    const results = await tx.examResult.findMany({ where: { schoolId: auth.schoolId, examSubjectId: paperId } });
    const byStudent = new Map(results.map((r) => [r.studentId, r]));
    return {
      exam: paper.exam.name,
      subject: paper.subject.name,
      section: sectionName(section),
      maxMarks: paper.maxMarks,
      submitted,
      published: Boolean(paper.exam.publishedAt),
      students: students.map(({ admissionDate, ...s }) => {
        const r = byStudent.get(s.id);
        return { ...s, marks: r?.marks ?? null, absent: r?.absent ?? false, remark: r?.remark ?? null };
      }),
    };
  });

export const saveMarks = (auth, paperId, sectionId, { entries }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const { paper, students, submitted } = await openSheet(tx, auth, paperId, sectionId);
    requireUnpublished(paper.exam);
    if (submitted && !auth.permissions.has(MANAGE)) throw conflict('These marks have been submitted. Ask the exam office to reopen the sheet.');
    const onRoll = new Set(students.map((s) => s.id));
    for (const e of entries) {
      if (!onRoll.has(e.studentId)) throw badRequest('A student in the list is not in this section');
      if (e.marks != null && Number(e.marks) > Number(paper.maxMarks)) throw badRequest(`Marks cannot be more than ${paper.maxMarks}`);
      const data = { marks: e.absent ? null : (e.marks ?? null), absent: e.absent, remark: e.remark ?? null, enteredBy: auth.userId };
      await tx.examResult.upsert({
        where: { schoolId_examSubjectId_studentId: { schoolId, examSubjectId: paperId, studentId: e.studentId } },
        create: { ...data, schoolId, examSubjectId: paperId, studentId: e.studentId },
        update: data,
      });
    }
    await record(tx, auth, { action: 'exam.marks_saved', entityType: 'exam_paper', entityId: paperId, metadata: { sectionId, count: entries.length } });
    return { saved: entries.length };
  });

export const submit = (auth, paperId, sectionId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const { paper, students, submitted } = await openSheet(tx, auth, paperId, sectionId);
    requireUnpublished(paper.exam);
    if (submitted) throw conflict('Already submitted');
    const done = await tx.examResult.count({
      where: { schoolId, examSubjectId: paperId, studentId: { in: students.map((s) => s.id) }, OR: [{ absent: true }, { marks: { not: null } }] },
    });
    if (!students.length || done < students.length) throw badRequest(`Enter marks or absence for every student first (${done} of ${students.length})`);
    await tx.markSubmission.create({ data: { schoolId, examSubjectId: paperId, sectionId, submittedBy: auth.userId } });
    await record(tx, auth, { action: 'exam.marks_submitted', entityType: 'exam_paper', entityId: paperId, metadata: { sectionId } });
  });

export const reopen = (auth, paperId, sectionId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { paper } = await openSheet(tx, auth, paperId, sectionId);
    requireUnpublished(paper.exam);
    await tx.markSubmission.deleteMany({ where: { schoolId: auth.schoolId, examSubjectId: paperId, sectionId } });
    await record(tx, auth, { action: 'exam.marks_reopened', entityType: 'exam_paper', entityId: paperId, metadata: { sectionId } });
  });

/* Publication */

export const publish = (auth, examId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    const exam = await findExam(tx, schoolId, examId);
    requireUnpublished(exam);
    if (!exam.subjects.length) throw badRequest('Add papers first');

    const sections = await sectionsWithClass(tx, schoolId, { classId: { in: exam.subjects.map((p) => p.classId) } });
    const waiting = [];
    const cards = [];
    for (const section of sections) {
      const students = await roll(tx, schoolId, section.id, exam.academicYearId);
      if (!students.length) continue;
      const papers = exam.subjects.filter((p) => p.classId === section.classId);
      for (const p of papers) {
        if (!p.submissions.some((s) => s.sectionId === section.id)) waiting.push(`${sectionName(section)} ${p.subject.name}`);
      }
      const results = await tx.examResult.findMany({
        where: { schoolId, examSubjectId: { in: papers.map((p) => p.id) }, studentId: { in: students.map((s) => s.id) } },
      });
      for (const student of students) {
        const lines = papers.map((p) => {
          const r = results.find((x) => x.examSubjectId === p.id && x.studentId === student.id);
          return { subject: p.subject.name, max: Number(p.maxMarks), marks: r?.marks == null ? null : Number(r.marks), absent: r?.absent ?? true, remark: r?.remark ?? null };
        });
        const total = lines.reduce((n, l) => n + (l.marks ?? 0), 0);
        const maxTotal = lines.reduce((n, l) => n + l.max, 0);
        const percentage = Math.round((total / maxTotal) * 10000) / 100;
        cards.push({
          schoolId, examId, studentId: student.id, lines, total, maxTotal, percentage,
          grade: gradeFor(exam.grading, percentage),
          passed: lines.every((l) => l.marks != null && (l.marks / l.max) * 100 >= exam.passPercent),
        });
      }
    }
    if (waiting.length) {
      throw conflict(`Marks are not submitted for: ${waiting.slice(0, 5).join(', ')}${waiting.length > 5 ? ` and ${waiting.length - 5} more` : ''}`);
    }
    if (!cards.length) throw badRequest('No students are enrolled in these classes');
    await tx.reportCard.createMany({ data: cards });
    await tx.examination.update({ where: { id: examId }, data: { publishedAt: new Date() } });
    await record(tx, auth, { action: 'exam.published', entityType: 'examination', entityId: examId, metadata: { reportCards: cards.length } });
    const byStudent = new Map(cards.map((c) => [c.studentId, c]));
    await notifyStudents(tx, schoolId, 'exam_results', [...byStudent.keys()], (student) => {
      const card = byStudent.get(student.id);
      return { examName: exam.name, percentage: Number(card.percentage), grade: card.grade };
    }, { dedupe: `${examId}:${Date.now()}` });
    return { reportCards: cards.length, studentIds: cards.map((c) => c.studentId) };
  });

export const withdraw = (auth, examId) =>
  withTenant(auth.schoolId, async (tx) => {
    const exam = await findExam(tx, auth.schoolId, examId);
    if (!exam.publishedAt) throw conflict('Results are not published');
    await tx.reportCard.deleteMany({ where: { schoolId: auth.schoolId, examId } });
    await tx.examination.update({ where: { id: examId }, data: { publishedAt: null } });
    await record(tx, auth, { action: 'exam.results_withdrawn', entityType: 'examination', entityId: examId });
  });

export const results = (auth, examId) =>
  withTenant(auth.schoolId, async (tx) => {
    await findExam(tx, auth.schoolId, examId);
    const rows = await tx.reportCard.findMany({
      where: { schoolId: auth.schoolId, examId },
      include: { student: { select: { fullName: true, studentCode: true } } },
      orderBy: { percentage: 'desc' },
    });
    return { items: rows.map(({ student, ...r }) => ({ ...r, studentName: student.fullName, studentCode: student.studentCode })) };
  });

/* What one student sees */

export const reportCardsOf = (tx, schoolId, studentId) =>
  tx.reportCard.findMany({
    where: { schoolId, studentId, exam: { publishedAt: { not: null } } },
    include: { exam: { select: { name: true, publishedAt: true, academicYear: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' },
  });

export const forStudent = (auth, studentId) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await visibleStudent(tx, auth, studentId, { select: { id: true } });
    const enrolment = await tx.enrollment.findFirst({ where: { schoolId, studentId, academicYear: { isCurrent: true }, status: 'ENROLLED' } });
    const papers = enrolment
      ? await tx.examinationSubject.findMany({
          where: { schoolId, classId: enrolment.classId, date: { gte: today() }, exam: { academicYearId: enrolment.academicYearId } },
          include: { exam: { select: { name: true } }, subject: { select: { name: true } } },
          orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
        })
      : [];
    const seats = await tx.seatAssignment.findMany({
      where: { schoolId, studentId, plan: { publishedAt: { not: null }, date: { gte: today() } } },
      include: { classroom: { select: { name: true } }, plan: { select: { date: true, examId: true } } },
    });
    return {
      upcoming: papers.map((p) => {
        const seat = seats.find((s) => s.plan.examId === p.examId && isoDate(s.plan.date) === isoDate(p.date));
        return {
          id: p.id, exam: p.exam.name, subject: p.subject.name, date: p.date, startTime: p.startTime, maxMarks: p.maxMarks,
          seat: seat ? { room: seat.classroom.name, bench: seat.benchNo, seat: seat.seatNo } : null,
        };
      }),
      reportCards: await reportCardsOf(tx, schoolId, studentId),
    };
  });

export async function reportCardPdf(auth, id) {
  const { card, school, student } = await withTenant(auth.schoolId, async (tx) => {
    const found = await tx.reportCard.findUnique({ ...key(auth.schoolId, id), include: { exam: { include: { academicYear: true } } } });
    if (!found) throw notFound('Report card');
    const staff = auth.permissions.has(MANAGE);
    const who = staff
      ? await tx.student.findUnique({ where: { id: found.studentId } })
      : await visibleStudent(tx, auth, found.studentId);
    if (!who) throw forbidden();
    return { card: found, student: who, school: await tx.school.findUnique({ where: { id: auth.schoolId } }) };
  });
  const body = await pdfBuffer((doc) => {
    doc.font('Helvetica-Bold').fontSize(16).text(school.name);
    doc.moveDown(0.5).fontSize(13).text(`Report card: ${card.exam.name}, ${card.exam.academicYear.name}`);
    doc.moveDown(0.5).font('Helvetica').fontSize(10).text(`${student.fullName} (${student.studentCode})`).moveDown();
    drawTable(doc, [
      { header: 'Subject', width: 30, value: (l) => l.subject },
      { header: 'Maximum', width: 12, value: (l) => l.max },
      { header: 'Obtained', width: 12, value: (l) => (l.absent ? 'Absent' : l.marks) },
      { header: 'Remark', width: 30, value: (l) => l.remark ?? '' },
    ], card.lines);
    doc.moveDown().font('Helvetica-Bold')
      .text(`Total ${Number(card.total)} of ${Number(card.maxTotal)}, ${Number(card.percentage)}%, grade ${card.grade}, ${card.passed ? 'passed' : 'not passed'}`);
  });
  return { body, mimeType: 'application/pdf', fileName: `report-${student.studentCode}.pdf` };
}
