// Demo data in a school of its own, so that it is never mixed with real records.
//
//   node scripts/demo-data.js <school code>            creates demo-<code>, mirroring its classes
//   node scripts/demo-data.js <school code> --remove   deletes demo-<code> and everything in it
//
// The source school is only read. The demo password is written to .env.demo, which is not committed.
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { prisma, findSchoolByCode, withTenant } from '../src/db/index.js';
import { registerSchool } from '../src/modules/auth/auth.service.js';
import { formatNumber } from '../src/utils/sequence.js';
import { hashPassword } from '../src/utils/password.js';

const [sourceCode, flag] = process.argv.slice(2);
if (!sourceCode || (flag && flag !== '--remove')) throw new Error('Usage: node scripts/demo-data.js <school code> [--remove]');
if (sourceCode.startsWith('demo-')) throw new Error('Give the code of the real school, not of the demo school');
const demoCode = `demo-${sourceCode}`;
const adminEmail = 'admin@demo.example';

const FIRST = ['Aarav', 'Diya', 'Vivaan', 'Ananya', 'Aditya', 'Ishita', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Arjun', 'Kavya', 'Ishaan', 'Priya', 'Reyansh', 'Riya', 'Ayaan', 'Sneha', 'Dhruv', 'Pooja'];
const LAST = ['Sharma', 'Verma', 'Jha', 'Mishra', 'Kumari', 'Singh', 'Yadav', 'Thakur', 'Gupta', 'Choudhary', 'Das', 'Prasad', 'Sinha'];
const FEMALE = new Set(['Diya', 'Ananya', 'Ishita', 'Meera', 'Saanvi', 'Kavya', 'Priya', 'Riya', 'Sneha', 'Pooja']);
const PER_SECTION = [8, 6, 9, 7, 10];
const day = (text) => new Date(`${text}T00:00:00.000Z`);

// The five school days (Monday to Saturday) before today.
function recentDays() {
  const days = [];
  for (let back = 1; days.length < 5; back += 1) {
    const date = day(new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10));
    if (date.getUTCDay() !== 0) days.push(date);
  }
  return days;
}

async function create() {
  if (await findSchoolByCode(demoCode)) throw new Error(`${demoCode} already exists. Run with --remove first.`);
  const source = await findSchoolByCode(sourceCode);
  if (!source) throw new Error(`No school has the code ${sourceCode}`);
  const { name, classes } = await withTenant(source.id, async (tx) => ({
    name: (await tx.school.findUnique({ where: { id: source.id }, select: { name: true } })).name,
    classes: await tx.schoolClass.findMany({
      where: { schoolId: source.id },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { name: true, sortOrder: true, sections: { orderBy: { name: 'asc' }, select: { name: true, capacity: true } } },
    }),
  }));
  if (!classes.length) throw new Error('The source school has no classes to mirror');

  const password = `Demo-${randomBytes(12).toString('base64url')}`;
  await registerSchool(
    { school: { name: `DEMO: ${name}`.slice(0, 160), code: demoCode }, admin: { fullName: 'Demo Admin', email: adminEmail, password } },
    { ip: '127.0.0.1', userAgent: 'demo-data script' },
  );
  const { id: schoolId } = await findSchoolByCode(demoCode);
  const passwordHash = await hashPassword(password);
  const days = recentDays();
  const startYear = new Date().getUTCMonth() >= 3 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;
  const totals = [];

  await withTenant(schoolId, async (tx) => {
    const year = await tx.academicYear.create({
      data: { schoolId, name: `${startYear} demo`, startDate: day(`${startYear}-04-01`), endDate: day(`${startYear + 1}-03-31`), isCurrent: true },
    });
    const roles = await tx.role.findMany({ where: { schoolId, key: { in: ['teacher', 'class_teacher'] } }, select: { id: true } });
    let student = 0;
    let teacher = 0;
    // Students are inserted together at the end, so that a distant database stays quick.
    const rows = { students: [], guardians: [], enrollments: [], attendance: [] };

    for (const source of classes) {
      const schoolClass = await tx.schoolClass.create({ data: { schoolId, name: source.name, sortOrder: source.sortOrder } });
      let count = 0;
      for (const { name: sectionName, capacity } of source.sections.length ? source.sections : [{ name: 'A', capacity: 40 }]) {
        const section = await tx.section.create({ data: { schoolId, classId: schoolClass.id, name: sectionName, capacity } });

        teacher += 1;
        const fullName = `Demo Teacher ${teacher}`;
        const email = `teacher${teacher}@demo.example`;
        const user = await tx.user.create({ data: { schoolId, email, fullName, passwordHash, status: 'ACTIVE' } });
        await tx.userRole.createMany({ data: roles.map((r) => ({ schoolId, userId: user.id, roleId: r.id })) });
        const record = await tx.teacher.create({ data: { schoolId, userId: user.id, employeeId: `DEMO-TCH-${teacher}`, fullName, email } });
        await tx.teacherAssignment.create({
          data: { schoolId, teacherId: record.id, academicYearId: year.id, sectionId: section.id, isClassTeacher: true },
        });

        const size = Math.min(PER_SECTION[teacher % PER_SECTION.length], capacity);
        for (let roll = 1; roll <= size; roll += 1) {
          student += 1;
          count += 1;
          const first = FIRST[(student * 7) % FIRST.length];
          const surname = LAST[(student * 5) % LAST.length];
          const age = 5 + (Number.parseInt(source.name, 10) || 1);
          const studentId = randomUUID();
          rows.students.push({
            id: studentId,
            schoolId,
            studentCode: formatNumber('DEMO-STU', student),
            admissionNo: formatNumber('DEMO-ADM', student),
            fullName: `${first} ${surname}`,
            dateOfBirth: day(`${startYear - age}-${String((student % 12) + 1).padStart(2, '0')}-${String((student % 27) + 1).padStart(2, '0')}`),
            gender: FEMALE.has(first) ? 'FEMALE' : 'MALE',
            address: 'Demo address (not a real place)',
            admissionDate: day(`${startYear}-04-01`),
          });
          rows.guardians.push({ schoolId, studentId, relation: 'FATHER', fullName: `Demo Parent ${student}`, phone: '0000000000', isPrimary: true });
          rows.enrollments.push({ schoolId, studentId, academicYearId: year.id, classId: schoolClass.id, sectionId: section.id, rollNo: roll });
          rows.attendance.push(...days.map((date, i) => ({
            schoolId, studentId, sectionId: section.id, academicYearId: year.id, date, markedBy: user.id,
            status: (student + i) % 11 === 0 ? 'ABSENT' : 'PRESENT',
          })));
        }
      }
      totals.push(`${source.name}: ${count}`);
    }
    await tx.student.createMany({ data: rows.students });
    await tx.studentGuardian.createMany({ data: rows.guardians });
    await tx.enrollment.createMany({ data: rows.enrollments });
    await tx.studentAttendance.createMany({ data: rows.attendance });
  }, { timeout: 180_000 });

  const file = process.env.DEMO_CREDENTIALS_FILE || fileURLToPath(new URL('../../.env.demo', import.meta.url));
  await writeFile(
    file,
    `# Sign in to the demo school. Not real data. Do not commit.\nDEMO_SCHOOL_CODE=${demoCode}\nDEMO_ADMIN_EMAIL=${adminEmail}\nDEMO_TEACHER_EMAIL=teacher1@demo.example\nDEMO_PASSWORD=${password}\n`,
  );
  console.log(`Created ${demoCode}. Students by class: ${totals.join(', ')}. Sign in details are in ${file}`);
}

// Tables refer to each other, so each pass deletes what it can until nothing is left.
async function remove() {
  const found = await findSchoolByCode(demoCode);
  if (!found) return console.log(`${demoCode} does not exist`);
  const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
  try {
    let tables = (await owner.$queryRaw`
      SELECT c.table_name::text AS name FROM information_schema.columns c
      JOIN information_schema.tables t USING (table_schema, table_name)
      WHERE c.table_schema = 'public' AND c.column_name = 'school_id' AND t.table_type = 'BASE TABLE'`).map((r) => r.name);
    const erase = (sql) =>
      owner.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.school_id', ${found.id}, true)`;
        await tx.$executeRawUnsafe(sql, found.id);
      });
    while (tables.length) {
      const left = [];
      let reason;
      for (const table of tables) {
        await erase(`DELETE FROM "${table}" WHERE school_id = $1::uuid`).catch((err) => {
          left.push(table);
          reason = err;
        });
      }
      if (left.length === tables.length) throw new Error(`Could not clear ${left.join(', ')}: ${reason.message}`);
      tables = left;
    }
    await erase('DELETE FROM schools WHERE id = $1::uuid');
    console.log(`Removed ${demoCode}`);
  } finally {
    await owner.$disconnect();
  }
}

try {
  await (flag ? remove() : create());
} finally {
  await prisma.$disconnect();
}
