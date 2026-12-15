// Seeds a school of realistic size in a throwaway local database, serves the API and measures
// the busiest reads under concurrency. Never point this at a real database.
// Usage: node scripts/load-test.js [students] [seconds per endpoint]
import { randomUUID } from 'node:crypto';
import { testEnv } from '../tests/testEnv.js';
import setup from '../tests/globalSetup.js';

Object.assign(process.env, testEnv, { TRUST_PROXY: '1' });
const STUDENTS = Number(process.argv[2] ?? 2000);
const SECONDS = Number(process.argv[3] ?? 10);
const CONNECTIONS = 20;
const TARGET_MS = 500;

const teardown = await setup();
let server;
try {
  const { default: autocannon } = await import('autocannon');
  const { PrismaClient } = await import('@prisma/client');
  const { default: request } = await import('supertest');
  const { app } = await import('../src/app.js');
  const owner = new PrismaClient({ datasourceUrl: testEnv.DIRECT_URL });

  const PASSWORD = 'correct horse battery';
  const registered = await request(app).post('/api/v1/auth/register-school').set('X-Requested-With', 'school-crm').send({
    school: { name: 'Load School', code: 'load-school' },
    admin: { fullName: 'Load Admin', email: 'load@example.test', password: PASSWORD },
    acceptTerms: true,
  });
  if (registered.status !== 201) throw new Error(`register failed ${registered.status}`);
  const token = registered.body.accessToken;
  const { id: schoolId } = (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`)).body.school;

  console.log(`Seeding ${STUDENTS} students`);
  const year = await owner.academicYear.create({
    data: { schoolId, name: '2026-27', startDate: new Date('2026-04-01'), endDate: new Date('2027-03-31'), isCurrent: true },
  });
  const sections = [];
  for (let c = 1; c <= 10; c += 1) {
    const cls = await owner.schoolClass.create({ data: { schoolId, name: `Class ${c}`, sortOrder: c } });
    for (const name of ['A', 'B', 'C', 'D']) sections.push(await owner.section.create({ data: { schoolId, classId: cls.id, name } }));
  }
  const students = Array.from({ length: STUDENTS }, (_, i) => ({
    id: randomUUID(), schoolId, studentCode: `STU-${i}`, admissionNo: `ADM-${i}`, fullName: `Student ${String(i).padStart(5, '0')}`,
    dateOfBirth: new Date('2012-01-01'), gender: i % 2 ? 'MALE' : 'FEMALE', admissionDate: new Date('2026-04-05'),
  }));
  await owner.student.createMany({ data: students });
  const placed = students.map((s, i) => ({ student: s, section: sections[i % sections.length], roll: Math.floor(i / sections.length) + 1 }));
  await owner.enrollment.createMany({
    data: placed.map((p) => ({ schoolId, studentId: p.student.id, academicYearId: year.id, classId: p.section.classId, sectionId: p.section.id, rollNo: p.roll })),
  });
  const accounts = students.map((s) => ({ id: randomUUID(), schoolId, studentId: s.id }));
  await owner.studentFeeAccount.createMany({ data: accounts });
  const obligations = placed.flatMap((p, i) =>
    [1, 2, 3, 4].map((term) => ({
      id: randomUUID(), schoolId, accountId: accounts[i].id, studentId: p.student.id, academicYearId: year.id, classId: p.section.classId,
      periodKey: `t${term}`, title: `Term ${term}`, amount: '5000.00', dueDate: new Date(`2026-${String(term * 3 + 1).padStart(2, '0').replace('13', '12')}-10`),
    })),
  );
  for (let i = 0; i < obligations.length; i += 5000) await owner.feeObligation.createMany({ data: obligations.slice(i, i + 5000) });
  // Sixty school days of registers.
  await owner.$executeRawUnsafe(`
    INSERT INTO student_attendance (id, school_id, student_id, section_id, academic_year_id, date, status, marked_by, created_at, updated_at)
    SELECT gen_random_uuid(), e.school_id, e.student_id, e.section_id, e.academic_year_id, d::date,
           (CASE WHEN random() < 0.07 THEN 'ABSENT' ELSE 'PRESENT' END)::"AttendanceStatus", '${randomUUID()}', now(), now()
    FROM student_academic_enrollments e, generate_series(current_date - 59, current_date, interval '1 day') d`);
  await owner.$executeRawUnsafe('ANALYZE');
  const attendanceRows = await owner.studentAttendance.count();
  await owner.$disconnect();
  console.log(`Seeded: ${STUDENTS} students, ${obligations.length} charges, ${attendanceRows} attendance marks`);

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const url = `http://localhost:${server.address().port}`;

  const endpoints = [
    ['Signed in user', '/api/v1/auth/me'],
    ['Class list (cached)', '/api/v1/academics/classes'],
    ['Student list page', '/api/v1/students?page=3&pageSize=20'],
    ['Student search', '/api/v1/students?search=Student%200012&pageSize=20'],
    ['One student fees', `/api/v1/fees/students/${students[7].id}`],
    ['Outstanding fees page', '/api/v1/fees/outstanding?pageSize=20'],
    ['Dashboard', '/api/v1/analytics/dashboard'],
  ];
  const timeOnce = async (path) => {
    const started = performance.now();
    await request(app).get(path).set('Authorization', `Bearer ${token}`).expect(200);
    return Math.round(performance.now() - started);
  };
  const uncached = await timeOnce('/api/v1/analytics/dashboard?date=2026-11-30');
  console.log(`Dashboard worked out from scratch, one request: ${uncached} ms`);

  let address = 0;
  const results = [];
  for (const [name, path] of endpoints) {
    const run = await autocannon({
      url: url + path,
      connections: CONNECTIONS,
      duration: SECONDS,
      headers: { authorization: `Bearer ${token}` },
      // A different client address each time, as many users would have.
      requests: [{ setupRequest: (req) => ({ ...req, headers: { ...req.headers, 'x-forwarded-for': `10.${(address >> 16) & 255}.${(address >> 8) & 255}.${++address & 255}` } }) }],
    });
    results.push({
      endpoint: name, 'req/s': Math.round(run.requests.average), 'p50 ms': run.latency.p50, 'p97.5 ms': run.latency.p97_5,
      errors: run.errors + run.timeouts, 'non 2xx': run.non2xx, [`under ${TARGET_MS} ms`]: run.latency.p97_5 <= TARGET_MS && !run.non2xx && !run.errors ? 'yes' : 'NO',
    });
  }
  console.log(`\n${CONNECTIONS} concurrent connections, ${SECONDS} s each. API, database and load tool on one machine.`);
  console.table(results);
} finally {
  server?.closeAllConnections();
  server?.close();
  const { prisma } = await import('../src/db/index.js');
  await prisma.$disconnect();
  await teardown();
}
process.exit(0);
