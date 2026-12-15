import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { withTenant } from '../src/db/index.js';
import { queueEventReminders } from '../src/modules/events/events.service.js';
import { attachRealtime } from '../src/realtime/index.js';
import { addDays, isoDate, today } from '../src/utils/dates.js';
import { api, createSchool, PASSWORD, tokenFromLink } from './helpers.js';
import { admit, setupAcademics } from './fixtures.js';

const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32)]);
const make = async (path, token, body) => (await api('post', path, token).send(body).expect(201)).body;
const day = (offset) => isoDate(addDays(today(), offset));

async function signIn(school, activation, email) {
  await api('post', '/auth/set-password').send({ token: tokenFromLink(activation.url), password: PASSWORD }).expect(204);
  return (await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD })).body.accessToken;
}

let school;
let other;
let parent;
let teacher;
let anu;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('events'));
  other = await createSchool('events-other');
  anu = await admit(school, 'Anu', school.sectionA.id);
  await admit(school, 'Bala', school.sectionB.id);
  const family = await make('/parents', school.token, { fullName: 'Anu Parent', email: 'anu.events@example.test', studentIds: [anu] });
  parent = await signIn(school, family.activation, 'anu.events@example.test');
  const made = await make('/teachers', school.token, { fullName: 'Ravi', email: 'ravi.events@example.test', createAccount: true });
  teacher = await signIn(school, made.activation, 'ravi.events@example.test');
});

const titles = async (token) => (await api('get', '/events', token).expect(200)).body.items.map((e) => e.title);

describe('events and calendar', () => {
  it('shows people only published events addressed to them', async () => {
    const base = { type: 'PTM', startsOn: day(10), published: true };
    await make('/events', school.token, { ...base, title: 'Open house' });
    await make('/events', school.token, { ...base, title: 'Staff training', audience: 'STAFF' });
    await make('/events', school.token, { ...base, title: 'Section B trip', type: 'TRIP', audience: 'SECTION', sectionId: school.sectionB.id });
    await make('/events', school.token, { ...base, title: 'Unannounced plan', published: false });
    expect(await titles(parent)).toEqual(['Open house']);
    expect((await titles(teacher)).sort()).toEqual(['Open house', 'Staff training']);
    expect(await titles(school.token)).toHaveLength(4);
    expect(await titles(other.token)).toEqual([]);
    await api('post', '/events', teacher).send({ ...base, title: 'x' }).expect(403);
  });

  it('rejects impossible dates and unknown sections', async () => {
    const base = { type: 'SPORTS', title: 'Meet', startsOn: day(5) };
    await api('post', '/events', school.token).send({ ...base, endsOn: day(4) }).expect(422);
    await api('post', '/events', school.token).send({ ...base, audience: 'SECTION' }).expect(422);
  });

  it('adds fee dates to the calendar from the ledger', async () => {
    await api('post', `/fees/students/${anu}/charges`, school.token).send({ title: 'Trip fee', amount: '200', dueDate: day(12) }).expect(201);
    const range = `/events/calendar?from=${day(0)}&to=${day(30)}`;
    const mine = (await api('get', range, parent).expect(200)).body.items;
    expect(mine.filter((i) => i.source === 'fee')).toMatchObject([{ startsOn: day(12) }]);
    expect((await api('get', range, teacher).expect(200)).body.items.some((i) => i.source === 'fee')).toBe(false);
    await api('get', `/events/calendar?from=2026-01-01&to=2028-01-01`, school.token).expect(422);
  });

  it('reminds once, on the chosen day', async () => {
    const event = await make('/events', school.token, { type: 'CULTURAL', title: 'Music evening', startsOn: day(2), published: true, remindDays: 3, audience: 'PARENTS' });
    const run = () => withTenant(school.schoolId, (tx) => queueEventReminders(tx, school.schoolId));
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    const inbox = (await api('get', '/notifications', parent).expect(200)).body.items;
    expect(inbox.some((n) => n.body.includes('Music evening'))).toBe(true);
    expect(event.remindedAt).toBeNull();
  });
});

describe('gallery', () => {
  const add = (token, query, body = PNG) => api('post', `/gallery?${new URLSearchParams(query)}`, token).set('Content-Type', 'application/octet-stream').set('X-File-Name', 'p.png').send(body);

  it('stores media privately and checks what it really is', async () => {
    await add(school.token, { kind: 'PHOTO', title: 'Fake' }, Buffer.from('<script>')).expect(415);
    await add(school.token, { kind: 'VIDEO', title: 'Not a video' }).expect(422);
    await add(school.token, { kind: 'CAMPUS', title: 'No campus' }).expect(422);
    await add(parent, { kind: 'PHOTO', title: 'x' }).expect(403);
    const shown = (await add(school.token, { kind: 'PHOTO', title: 'Sports day' }).expect(201)).body;
    const staffOnly = (await add(school.token, { kind: 'POSTER', title: 'Duty roster', audience: 'STAFF' }).expect(201)).body;
    expect(shown.storageKey).toBeUndefined();
    await api('get', `/gallery/${shown.id}/file`, parent).expect(200);
    await api('get', `/gallery/${staffOnly.id}/file`, parent).expect(404);
    await api('get', `/gallery/${shown.id}/file`, other.token).expect(404);
    await api('get', `/gallery/${shown.id}/file`).expect(401);

    await api('patch', `/gallery/${shown.id}`, school.token).send({ published: false }).expect(204);
    await api('get', `/gallery/${shown.id}/file`, parent).expect(404);
    await api('delete', `/gallery/${shown.id}`, school.token).expect(204);
    await api('get', `/gallery/${shown.id}/file`, school.token).expect(404);
  });
});

describe('dashboard', () => {
  const get = async (query = '', token = school.token) => (await api('get', `/analytics/dashboard${query}`, token).expect(200)).body;

  it('matches the records it summarises', async () => {
    await api('put', '/attendance/register', school.token)
      .send({ sectionId: school.sectionA.id, date: day(0), entries: [{ studentId: anu, status: 'ABSENT' }] })
      .expect(200);
    await api('post', `/fees/students/${anu}/payments`, school.token).set('Idempotency-Key', randomUUID()).send({ amount: '150.50', method: 'CASH' }).expect(201);
    await make('/admissions', school.token, {
      studentName: 'Waiting', dateOfBirth: '2012-01-01', gender: 'FEMALE', parentPhone: '9800000000', classId: school.class10.id, academicYearId: school.year.id,
    });
    const all = await get();
    expect(all.cards).toMatchObject({
      students: 2, teachers: 1, staff: 0, classes: 1, subjects: 2, pendingAdmissions: 1,
      collected: '150.50', monthlyRevenue: '150.50', pending: '49.50',
    });
    expect(all.attendanceToday).toMatchObject({ marked: 1, absent: 1, percentage: 0 });
    expect(all.charts.classStudents).toEqual([{ label: 'Class 10', value: 2 }]);
    expect(all.charts.revenueTrend).toHaveLength(12);
    expect(all.charts.revenueTrend.at(-1).value).toBe(150.5);
    expect(all.charts.pendingByClass).toEqual([{ label: 'Class 10', value: 49.5 }]);
    expect(all.tables.absentStudents).toMatchObject([{ name: 'Anu', section: 'Class 10 A' }]);
    expect(all.tables.pendingPayments).toMatchObject([{ name: 'Anu', amount: '49.50' }]);
    expect(all.tables.recentCollections).toMatchObject([{ amount: '150.50', name: 'Anu' }]);
  });

  it('narrows every figure to the chosen section', async () => {
    const b = await get(`?sectionId=${school.sectionB.id}`);
    expect(b.cards).toMatchObject({ students: 1, collected: '0.00', pending: '0.00' });
    expect(b.attendanceToday.marked).toBe(0);
    expect(b.tables.pendingPayments).toEqual([]);
    expect((await get('?paymentStatus=OVERDUE')).tables.pendingPayments).toEqual([]);
  });

  it('hides money without the financial permission and hides everything without the dashboard one', async () => {
    const role = await make('/roles', school.token, { name: 'Head of academics', permissionKeys: ['analytics.read'] });
    const made = await make('/users', school.token, { fullName: 'Head', email: 'head.events@example.test', roleIds: [role.id] });
    const head = await signIn(school, made.activation, 'head.events@example.test');
    const view = await get('', head);
    expect(view.financeVisible).toBe(false);
    expect(view.cards.pending).toBeUndefined();
    expect(view.tables.recentCollections).toBeUndefined();
    await api('get', '/analytics/dashboard', teacher).expect(403);
    await api('get', '/analytics/dashboard', parent).expect(403);
  });

  it('does not count another school and exports the academic report', async () => {
    expect((await get('', other.token)).cards).toMatchObject({ students: 0, teachers: 0 });
    const report = (await api('get', '/analytics/reports/academic', school.token).expect(200)).body;
    expect(report.rows).toMatchObject([{ section: 'A', students: 1, attendance: 0 }, { section: 'B', students: 1 }]);
    const file = await api('get', '/analytics/reports/academic/export?format=pdf', school.token).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
  });
});

describe('live updates', () => {
  let server;
  let url;
  const sockets = [];
  beforeAll(async () => {
    server = createServer(app);
    attachRealtime(server);
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://localhost:${server.address().port}`;
  });
  afterAll(() => {
    for (const s of sockets) s.close();
    server.closeAllConnections();
    server.close();
  });

  const open = (token) =>
    new Promise((resolve, reject) => {
      const socket = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(socket);
      socket.areas = [];
      socket.on('changed', (e) => socket.areas.push(e));
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

  it('refuses a connection without a valid token', async () => {
    await expect(open('nonsense')).rejects.toThrow('unauthorized');
  });

  it('tells only permitted people of the same school, and sends no records', async () => {
    const [office, family, staff, stranger] = await Promise.all([school.token, parent, teacher, other.token].map(open));
    await make('/admissions', school.token, {
      studentName: 'Live', dateOfBirth: '2012-01-01', gender: 'MALE', parentPhone: '9800000000', classId: school.class10.id, academicYearId: school.year.id,
    });
    await settle();
    expect(office.areas).toContainEqual({ area: 'admissions' });
    expect(family.areas.map((e) => e.area)).not.toContain('admissions');
    expect(staff.areas.map((e) => e.area)).not.toContain('admissions');
    expect(stranger.areas).toEqual([]);
    expect(office.areas.every((e) => Object.keys(e).join() === 'area')).toBe(true);
  });
});
