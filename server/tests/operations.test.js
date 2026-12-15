import { beforeAll, describe, expect, it } from 'vitest';
import { arrange, requiredBenches } from '../src/modules/seating/seating.engine.js';
import { isoDate, today, addDays } from '../src/utils/dates.js';
import { api, createSchool, PASSWORD, tokenFromLink } from './helpers.js';
import { admit, setupAcademics } from './fixtures.js';

const make = async (path, token, body) => (await api('post', path, token).send(body).expect(201)).body;

async function signIn(school, activation, email) {
  await api('post', '/auth/set-password').send({ token: tokenFromLink(activation.url), password: PASSWORD }).expect(204);
  return (await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD })).body.accessToken;
}

// A year that contains today, so that registers can be taken in these tests whenever they run.
async function currentYear(school) {
  const now = today();
  const year = await make('/academics/years', school.token, {
    name: 'Now', startDate: isoDate(addDays(now, -200)), endDate: isoDate(addDays(now, 160)), isCurrent: true,
  });
  school.year = year;
}

let school;
let other;
let teacher;
let parent;
let students;
let teacherRow;
const day = isoDate(today());

beforeAll(async () => {
  school = await setupAcademics(await createSchool('ops'));
  other = await setupAcademics(await createSchool('ops-other'));
  await currentYear(school);
  students = [];
  for (const name of ['Anu', 'Bala', 'Chetan']) students.push(await admit(school, name, school.sectionA.id));
  for (const name of ['Divya', 'Esha']) students.push(await admit(school, name, school.sectionB.id));

  const made = await make('/teachers', school.token, { fullName: 'Meera Nair', email: 'meera.ops@example.test', createAccount: true });
  teacherRow = made.teacher ?? made;
  teacher = await signIn(school, made.activation, 'meera.ops@example.test');
  await make('/assignments', school.token, { teacherId: teacherRow.id, academicYearId: school.year.id, sectionId: school.sectionA.id, subjectId: school.maths.id });

  const family = await make('/parents', school.token, { fullName: 'Anu Parent', email: 'anu.parent@example.test', studentIds: [students[0]] });
  parent = await signIn(school, family.activation, 'anu.parent@example.test');
});

describe('attendance', () => {
  const save = (token, sectionId, entries, extra = {}) => api('put', '/attendance/register', token).send({ sectionId, date: day, entries, ...extra });
  const all = (status) => students.slice(0, 3).map((studentId) => ({ studentId, status }));

  it('lets a teacher mark only assigned sections', async () => {
    await save(teacher, school.sectionB.id, [{ studentId: students[3], status: 'PRESENT' }]).expect(404);
    await save(teacher, school.sectionA.id, [{ studentId: students[3], status: 'PRESENT' }]).expect(422);
    await save(teacher, school.sectionA.id, all('PRESENT')).expect(200);
    await save(parent, school.sectionA.id, all('ABSENT')).expect(403);
  });

  it('requires a reason to change a submitted register and keeps the history', async () => {
    const change = [{ studentId: students[0], status: 'ABSENT' }];
    await save(teacher, school.sectionA.id, change).expect(422);
    await save(teacher, school.sectionA.id, change, { reason: 'Marked wrongly' }).expect(200);
    const staffView = (await api('get', `/attendance/students/${students[0]}`, teacher).expect(200)).body;
    expect(staffView.summary).toMatchObject({ days: 1, absent: 1, percentage: 0 });
    expect(staffView.records[0].corrections[0]).toMatchObject({ fromStatus: 'PRESENT', toStatus: 'ABSENT', reason: 'Marked wrongly' });
    const familyView = (await api('get', `/attendance/students/${students[0]}`, parent).expect(200)).body;
    expect(familyView.records[0].corrections).toBeUndefined();
    await api('get', `/attendance/students/${students[1]}`, parent).expect(404);
  });

  it('refuses future dates and old registers from teachers', async () => {
    const body = { sectionId: school.sectionA.id, entries: all('PRESENT') };
    await api('put', '/attendance/register', school.token).send({ ...body, date: isoDate(addDays(today(), 1)) }).expect(422);
    await api('put', '/attendance/register', teacher).send({ ...body, date: isoDate(addDays(today(), -30)) }).expect(403);
  });

  it('reports the day and exports a section', async () => {
    const overview = (await api('get', `/attendance/reports/overview?date=${day}`, school.token).expect(200)).body;
    expect(overview.sections.find((s) => s.sectionId === school.sectionA.id)).toMatchObject({ total: 3, present: 2, absent: 1, unmarked: 0 });
    expect(overview.sections.find((s) => s.sectionId === school.sectionB.id)).toMatchObject({ total: 2, unmarked: 2 });
    await api('get', `/attendance/reports/section/export?sectionId=${school.sectionA.id}&format=pdf`, teacher).expect('Content-Type', /pdf/);
    await api('put', '/attendance/teachers', school.token).send({ date: day, entries: [{ teacherId: teacherRow.id, status: 'LATE' }] }).expect(200);
    const report = (await api('get', '/attendance/reports/teachers', school.token).expect(200)).body;
    expect(report.items[0]).toMatchObject({ name: 'Meera Nair', late: 1, percentage: 100 });
  });
});

describe('timetable', () => {
  let p1;
  let room;
  let draftA;

  beforeAll(async () => {
    p1 = await make('/timetables/periods', school.token, { name: 'Period 1', startTime: '09:00', endTime: '09:45' });
    const campus = await make('/locations/campuses', school.token, { name: 'Main' });
    room = await make('/locations/classrooms', school.token, { locationId: campus.id, name: 'Room 1', roomNumber: '1', benchCount: 4, studentsPerBench: 2 });
    school.room = room;
    school.campus = campus;
    draftA = await make('/timetables', school.token, { sectionId: school.sectionA.id, academicYearId: school.year.id });
  });

  const put = (timetable, body) => api('put', `/timetables/${timetable.id}/entries`, school.token).send(body);

  it('refuses overlapping periods and lessons the class does not take', async () => {
    await api('post', '/timetables/periods', school.token).send({ name: 'Clash', startTime: '09:30', endTime: '10:00' }).expect(409);
    await put(draftA, { day: 7, periodId: p1.id, subjectId: school.maths.id }).expect(422);
  });

  it('stops a teacher or a room being in two places at once', async () => {
    const lesson = { day: 1, periodId: p1.id, subjectId: school.maths.id, teacherId: teacherRow.id, classroomId: room.id };
    await put(draftA, lesson).expect(200);
    await api('post', `/timetables/${draftA.id}/publish`, school.token).expect(200);
    await put(draftA, lesson).expect(409); // published versions are frozen

    const draftB = await make('/timetables', school.token, { sectionId: school.sectionB.id, academicYearId: school.year.id });
    expect((await put(draftB, { ...lesson, classroomId: null }).expect(409)).body.error.message).toMatch(/Meera Nair/);
    expect((await put(draftB, { ...lesson, teacherId: null }).expect(409)).body.error.message).toMatch(/Room Room 1/);
    await put(draftB, { ...lesson, day: 2 }).expect(200);
  });

  it('keeps the earlier version when a new one is published', async () => {
    const next = await make('/timetables', school.token, { sectionId: school.sectionA.id, academicYearId: school.year.id });
    expect(next).toMatchObject({ version: 2, status: 'DRAFT' });
    expect(next.entries).toHaveLength(1);
    await put(next, { day: 3, periodId: p1.id, subjectId: school.english.id }).expect(200);
    await api('post', `/timetables/${next.id}/publish`, school.token).expect(200);
    const versions = (await api('get', `/timetables?sectionId=${school.sectionA.id}`, school.token).expect(200)).body.items;
    expect(versions.map((v) => v.status)).toEqual(['PUBLISHED', 'ARCHIVED']);
  });

  it('shows teachers and families their own week', async () => {
    const mine = (await api('get', '/timetables/mine', teacher).expect(200)).body.items;
    expect(mine[0].title).toBe('My teaching week');
    const family = (await api('get', '/timetables/mine', parent).expect(200)).body.items;
    expect(family[0].entries).toHaveLength(2);
    await api('get', `/timetables/${draftA.id}`, teacher).expect(403);
  });
});

describe('examinations', () => {
  let exam;
  let paper;
  const sheet = (sectionId) => `/exams/sheets/${paper.id}/${sectionId}`;
  const marks = (list) => ({ entries: list.map(([studentId, value]) => ({ studentId, marks: value, absent: value === null })) });

  beforeAll(async () => {
    exam = await make('/exams', school.token, { academicYearId: school.year.id, name: 'Term 1' });
    const withPaper = await make(`/exams/${exam.id}/subjects`, school.token, {
      classId: school.class10.id, subjectId: school.maths.id, date: isoDate(addDays(today(), 10)), startTime: '10:00', maxMarks: 80,
    });
    [paper] = withPaper.subjects;
  });

  it('limits mark entry to the assigned teacher and to the maximum', async () => {
    await api('get', sheet(school.sectionB.id), teacher).expect(404);
    await api('put', sheet(school.sectionA.id), teacher).send(marks([[students[0], 81]])).expect(422);
    await api('put', sheet(school.sectionA.id), teacher).send(marks([[students[0], 72]])).expect(200);
    await api('post', `${sheet(school.sectionA.id)}/submit`, teacher).expect(422);
  });

  it('publishes only when every sheet is submitted', async () => {
    await api('put', sheet(school.sectionA.id), teacher).send(marks([[students[1], 20], [students[2], null]])).expect(200);
    await api('post', `${sheet(school.sectionA.id)}/submit`, teacher).expect(204);
    await api('put', sheet(school.sectionA.id), teacher).send(marks([[students[0], 73]])).expect(409);
    await api('post', `/exams/${exam.id}/publish`, school.token).expect(409);
    await api('post', `/exams/${exam.id}/publish`, teacher).expect(403);
    const before = (await api('get', `/exams/students/${students[0]}`, parent).expect(200)).body;
    expect(before.reportCards).toHaveLength(0);
    expect(before.upcoming).toHaveLength(1);

    await api('put', sheet(school.sectionB.id), school.token).send(marks([[students[3], 80], [students[4], 40]])).expect(200);
    await api('post', `${sheet(school.sectionB.id)}/submit`, school.token).expect(204);
    expect((await api('post', `/exams/${exam.id}/publish`, school.token).expect(200)).body.reportCards).toBe(5);
  });

  it('computes grades and lets a family read only its own card', async () => {
    const results = (await api('get', `/exams/${exam.id}/results`, school.token).expect(200)).body.items;
    const of = (id) => results.find((r) => r.studentId === id);
    expect(of(students[0])).toMatchObject({ percentage: '90', grade: 'A2', passed: true });
    expect(of(students[1])).toMatchObject({ percentage: '25', grade: 'E', passed: false });
    expect(of(students[2])).toMatchObject({ percentage: '0', passed: false });
    await api('get', `/exams/report-cards/${of(students[0]).id}/pdf`, parent).expect(200).expect('Content-Type', /pdf/);
    await api('get', `/exams/report-cards/${of(students[1]).id}/pdf`, parent).expect(404);
    await api('get', `/exams/report-cards/${of(students[0]).id}/pdf`, other.token).expect(404);
    await api('put', sheet(school.sectionB.id), school.token).send(marks([[students[3], 1]])).expect(409);
  });

  it('hides results again when they are withdrawn', async () => {
    await api('post', `/exams/${exam.id}/withdraw`, school.token).expect(204);
    expect((await api('get', `/exams/students/${students[0]}`, parent).expect(200)).body.reportCards).toHaveLength(0);
  });

  describe('seating', () => {
    let plan;
    let examDay;
    const body = (extra) => ({ examId: exam.id, date: examDay, classroomIds: [school.room.id], strategy: 'MIXED', perBench: 2, ...extra });

    beforeAll(() => {
      examDay = isoDate(addDays(today(), 10));
    });

    it('refuses when there are not enough seats', async () => {
      const res = await api('post', '/seating/plans', school.token).send(body({ perBench: 1 })).expect(422);
      expect(res.body.error.message).toMatch(/5 students need 5 benches/);
    });

    it('seats every student once and mixes sections on a bench', async () => {
      plan = await make('/seating/plans', school.token, body());
      const seats = plan.rooms[0].seats;
      expect(seats).toHaveLength(5);
      expect(new Set(seats.map((s) => `${s.benchNo}:${s.seatNo}`)).size).toBe(5);
      const firstBench = seats.filter((s) => s.benchNo === 1);
      expect(new Set(firstBench.map((s) => s.sectionId)).size).toBe(2);
    });

    it('swaps two students on a manual move and validates the seat', async () => {
      const [a, b] = plan.rooms[0].seats;
      const move = (to) => api('post', `/seating/plans/${plan.id}/move`, school.token).send({ studentId: a.studentId, classroomId: school.room.id, ...to });
      await move({ benchNo: 9, seatNo: 1 }).expect(422);
      await move({ benchNo: 1, seatNo: 3 }).expect(422);
      const after = (await move({ benchNo: b.benchNo, seatNo: b.seatNo }).expect(200)).body.rooms[0].seats;
      expect(after).toHaveLength(5);
      expect(after.find((s) => s.studentId === b.studentId)).toMatchObject({ benchNo: a.benchNo, seatNo: a.seatNo });
    });

    it('freezes a published plan and shows the family their seat', async () => {
      await api('post', `/seating/plans/${plan.id}/publish`, school.token).expect(204);
      await api('post', '/seating/plans', school.token).send(body()).expect(409);
      const view = (await api('get', `/exams/students/${students[0]}`, parent).expect(200)).body;
      expect(view.upcoming[0].seat).toMatchObject({ room: 'Room 1' });
      await api('get', `/seating/plans/${plan.id}/pdf`, school.token).expect('Content-Type', /pdf/);
      await api('get', `/seating/plans/${plan.id}`, teacher).expect(403);
      await api('get', `/seating/plans/${plan.id}`, other.token).expect(404);
    });
  });
});

describe('seating engine', () => {
  const students = Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, classOrder: 10, sectionId: i < 7 ? 'A' : 'B', rollNo: i < 7 ? i + 1 : i - 6 }));
  const rooms = [{ classroomId: 'r1', benches: 4, perBench: 2 }, { classroomId: 'r2', benches: 4, perBench: 2 }];
  const sectionOf = (id) => students.find((s) => s.id === id).sectionId;

  it('computes benches needed', () => expect(requiredBenches(13, 2)).toBe(7));

  it.each(['CLASS_WISE', 'SECTION_WISE', 'MIXED', 'ALTERNATE_ROLL', 'CUSTOM'])('%s gives every student one seat', (strategy) => {
    const seats = arrange(students, rooms, strategy, ['B', 'A']);
    expect(seats).toHaveLength(13);
    expect(new Set(seats.map((s) => s.studentId)).size).toBe(13);
    expect(new Set(seats.map((s) => `${s.classroomId}:${s.benchNo}:${s.seatNo}`)).size).toBe(13);
  });

  it('applies the ordering rules', () => {
    const benchShared = (seats) => seats.filter((s) => s.benchNo === 4 && s.classroomId === 'r1').map((s) => sectionOf(s.studentId));
    expect(benchShared(arrange(students, rooms, 'CLASS_WISE'))).toEqual(['A', 'B']);
    expect(benchShared(arrange(students, rooms, 'SECTION_WISE'))).toEqual(['A']);
    expect(sectionOf(arrange(students, rooms, 'CUSTOM', ['B', 'A'])[0].studentId)).toBe('B');
    expect(arrange(students, [rooms[0]], 'MIXED')).toBeNull();
  });
});

describe('homework and performance', () => {
  it('limits homework to assigned subjects and shows it to the family', async () => {
    const body = { sectionId: school.sectionA.id, subjectId: school.maths.id, title: 'Exercise 4', dueDate: isoDate(addDays(today(), 3)) };
    await api('post', '/homework', teacher).send({ ...body, subjectId: school.english.id }).expect(403);
    await api('post', '/homework', teacher).send({ ...body, sectionId: school.sectionB.id }).expect(403);
    await api('post', '/homework', teacher).send(body).expect(201);
    expect((await api('get', `/homework?studentId=${students[0]}`, parent).expect(200)).body.items).toHaveLength(1);
    await api('get', `/homework?sectionId=${school.sectionB.id}`, parent).expect(404);
    await api('post', '/homework', parent).send(body).expect(403);
  });

  it('records remarks for taught students only', async () => {
    await api('post', `/performance/students/${students[3]}/remarks`, teacher).send({ text: 'x' }).expect(404);
    await api('post', `/performance/students/${students[0]}/remarks`, teacher).send({ text: 'Works carefully' }).expect(201);
    const view = (await api('get', `/performance/students/${students[0]}`, parent).expect(200)).body;
    expect(view.remarks[0]).toMatchObject({ text: 'Works carefully', authorName: 'Meera Nair' });
    expect(view.attendance.days).toBe(1);
  });
});
