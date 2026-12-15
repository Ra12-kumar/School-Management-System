import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { withTenant } from '../src/db/index.js';
import { dispatch } from '../src/modules/notifications/dispatcher.js';
import { providers } from '../src/modules/notifications/providers.js';
import { isoDate, today } from '../src/utils/dates.js';
import { api, createSchool, PASSWORD, tokenFromLink } from './helpers.js';
import { admit, setupAcademics } from './fixtures.js';

const make = async (path, token, body) => (await api('post', path, token).send(body).expect(201)).body;

async function signIn(school, activation, email) {
  await api('post', '/auth/set-password').send({ token: tokenFromLink(activation.url), password: PASSWORD }).expect(204);
  return (await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD })).body.accessToken;
}

let school;
let other;
let parent;
let teacher;
let anu;
let bala;

const logOf = async (query = '', token = school.token) => (await api('get', `/notifications/log?pageSize=100${query}`, token).expect(200)).body.items;
const inboxOf = async (token) => (await api('get', '/notifications?pageSize=100', token).expect(200)).body;

beforeAll(async () => {
  school = await setupAcademics(await createSchool('comms'));
  other = await createSchool('comms-other');
  anu = await admit(school, 'Anu', school.sectionA.id);
  bala = await admit(school, 'Bala', school.sectionB.id);

  const family = await make('/parents', school.token, { fullName: 'Anu Parent', email: 'anu.comms@example.test', phone: '9876500000', studentIds: [anu] });
  parent = await signIn(school, family.activation, 'anu.comms@example.test');

  const made = await make('/teachers', school.token, { fullName: 'Ravi Kumar', email: 'ravi.comms@example.test', createAccount: true });
  teacher = await signIn(school, made.activation, 'ravi.comms@example.test');
  await make('/assignments', school.token, { teacherId: (made.teacher ?? made).id, academicYearId: school.year.id, sectionId: school.sectionA.id, subjectId: school.maths.id });
});

describe('consent', () => {
  const progress = (token, studentId) => api('post', `/notifications/progress-reports/${studentId}`, token).send({ remarks: 'Works carefully', improvement: 'Show working' });

  it('sends only in the app until the parent agrees to an outside channel', async () => {
    await progress(teacher, anu).expect(200);
    const rows = await logOf();
    expect(rows.filter((r) => r.templateKey === 'progress_report').map((r) => r.channel)).toEqual(['IN_APP']);
    const own = (await inboxOf(parent)).items.find((n) => n.subject === 'Progress report');
    expect(own.body).toContain('Works carefully');
    expect(own.body).toContain('Class 10 A');
  });

  it('adds channels the parent chose', async () => {
    await api('put', '/parents/me/preferences', parent).send({ allowEmail: true, allowSms: true, allowWhatsapp: false }).expect(200);
    await progress(teacher, anu).expect(200);
    const channels = (await logOf()).filter((r) => r.templateKey === 'progress_report').map((r) => r.channel).sort();
    expect(channels).toEqual(['EMAIL', 'IN_APP', 'IN_APP', 'SMS']);
  });

  it('keeps a teacher to their own students', async () => {
    await progress(teacher, bala).expect(404);
    await progress(parent, anu).expect(403);
  });
});

describe('delivery', () => {
  const outside = async () => (await logOf()).filter((r) => r.channel !== 'IN_APP');

  it('says a channel is not set up instead of pretending to send', async () => {
    await dispatch(school.schoolId);
    const rows = await outside();
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(['NOT_CONFIGURED']));
    expect(rows.every((r) => !r.sentAt && !r.deliveredAt)).toBe(true);
  });

  it('retries a failing provider and gives up after five attempts', async () => {
    const configured = vi.spyOn(providers.EMAIL, 'configured').mockReturnValue(true);
    const send = vi.spyOn(providers.EMAIL, 'send').mockRejectedValue(new Error('mailbox unavailable'));
    const [email] = (await outside()).filter((r) => r.channel === 'EMAIL');
    await api('post', '/notifications/retry', school.token).send({ ids: [email.id] }).expect(200);
    for (let i = 0; i < 6; i += 1) {
      await dispatch(school.schoolId);
      // Bring the next attempt forward rather than waiting out the delay.
      await withTenant(school.schoolId, (tx) => tx.notification.updateMany({ where: { id: email.id, status: 'QUEUED' }, data: { nextAttemptAt: new Date() } }));
    }
    const after = (await outside()).find((r) => r.id === email.id);
    expect(send).toHaveBeenCalledTimes(5);
    expect(after).toMatchObject({ status: 'FAILED', attempts: 5, error: 'mailbox unavailable' });
    expect(after.logs.length).toBeGreaterThanOrEqual(5);
    configured.mockRestore();
    send.mockRestore();
  });

  it('records a provider acceptance as sent, not delivered, and never sends twice', async () => {
    const configured = vi.spyOn(providers.SMS, 'configured').mockReturnValue(true);
    const send = vi.spyOn(providers.SMS, 'send').mockResolvedValue('SM123');
    const sms = (await outside()).find((r) => r.channel === 'SMS');
    await api('post', '/notifications/retry', school.token).send({ ids: [sms.id] }).expect(200);
    await Promise.all([dispatch(school.schoolId), dispatch(school.schoolId)]);
    expect(send).toHaveBeenCalledTimes(1);
    const after = (await outside()).find((r) => r.id === sms.id);
    expect(after).toMatchObject({ status: 'SENT', providerMessageId: 'SM123', deliveredAt: null });
    configured.mockRestore();
    send.mockRestore();
  });
});

describe('events that send messages', () => {
  const count = async (templateKey) => (await logOf('&channel=IN_APP')).filter((r) => r.templateKey === templateKey).length;

  it('confirms admission to the parents', async () => {
    const before = await count('admission_confirmation');
    const chitra = await admit(school, 'Chitra', school.sectionA.id);
    expect(chitra).toBeTruthy();
    // No parent or student account yet, so there is nobody to tell.
    expect(await count('admission_confirmation')).toBe(before);
  });

  it('tells the parent once about an absence', async () => {
    const day = isoDate(today());
    const save = (status, reason) => api('put', '/attendance/register', school.token).send({ sectionId: school.sectionA.id, date: day, entries: [{ studentId: anu, status }], reason });
    await save('ABSENT').expect(200);
    await save('PRESENT', 'Came late').expect(200);
    await save('ABSENT', 'Left again').expect(200);
    expect(await count('absence')).toBe(1);
  });

  it('respects a template the school switched off', async () => {
    await api('put', '/notifications/templates/payment_receipt/IN_APP', school.token).send({ body: 'Paid {{amount}}', isActive: false }).expect(200);
    const category = await make('/fees/categories', school.token, { name: 'Tuition' });
    const structure = await make('/fees/structures', school.token, {
      name: 'Class 10 fees', academicYearId: school.year.id, classId: school.class10.id,
      items: [{ categoryId: category.id, amount: '1000', frequency: 'ONCE', firstDueDate: '2026-04-10' }],
    });
    await api('post', `/fees/structures/${structure.id}/assign`, school.token).send({}).expect(200);
    await api('post', `/fees/students/${anu}/payments`, school.token).set('Idempotency-Key', randomUUID()).send({ amount: '100', method: 'CASH' }).expect(201);
    expect(await count('payment_receipt')).toBe(0);
    await api('put', '/notifications/templates/payment_receipt/IN_APP', school.token).send({ body: 'Paid Rs {{amount}} for {{studentName}}', isActive: true }).expect(200);
    await api('post', `/fees/students/${anu}/payments`, school.token).set('Idempotency-Key', randomUUID()).send({ amount: '100', method: 'CASH' }).expect(201);
    expect((await inboxOf(parent)).items.map((n) => n.body)).toContain('Paid Rs 100.00 for Anu');
  });

  it('sends one fee reminder per student per day', async () => {
    const first = (await api('post', '/notifications/fee-reminders', school.token).send({}).expect(200)).body;
    expect(first.queued).toBeGreaterThan(0);
    const second = (await api('post', '/notifications/fee-reminders', school.token).send({}).expect(200)).body;
    expect(second.queued).toBe(0);
    await api('post', '/notifications/fee-reminders', parent).send({}).expect(403);
  });
});

describe('templates and approval', () => {
  it('rejects unknown fields and previews known ones', async () => {
    await api('put', '/notifications/templates/absence/SMS', school.token).send({ body: 'Hello {{password}}' }).expect(422);
    const preview = (await api('post', '/notifications/templates/preview', school.token).send({ key: 'absence', body: '{{studentName}} away' }).expect(200)).body;
    expect(preview.body).toBe('[studentName] away');
    await api('put', '/notifications/templates/absence/SMS', teacher).send({ body: 'x' }).expect(403);
  });

  it('holds messages that need approval until the office releases them', async () => {
    await api('put', '/notifications/templates/progress_report/EMAIL', school.token).send({ body: '{{remarks}}', requiresApproval: true }).expect(200);
    await api('post', `/notifications/progress-reports/${anu}`, teacher).send({ remarks: 'Needs approval' }).expect(200);
    const held = (await logOf('&status=PENDING_APPROVAL'))[0];
    expect(held.body).toBe('Needs approval');
    await dispatch(school.schoolId);
    expect((await logOf('&status=PENDING_APPROVAL')).length).toBe(1);
    await api('post', '/notifications/approve', teacher).send({ ids: [held.id] }).expect(403);
    expect((await api('post', '/notifications/approve', school.token).send({ ids: [held.id] }).expect(200)).body.count).toBe(1);
  });
});

describe('announcements and inbox', () => {
  it('limits teachers to their sections and shows each person their own', async () => {
    await api('post', '/notifications/announcements', teacher).send({ title: 'All', body: 'x', audience: 'ALL' }).expect(403);
    await api('post', '/notifications/announcements', teacher).send({ title: 'B', body: 'x', audience: 'SECTION', sectionId: school.sectionB.id }).expect(403);
    await make('/notifications/announcements', teacher, { title: 'Bring geometry box', body: 'On Monday', audience: 'SECTION', sectionId: school.sectionA.id });
    await make('/notifications/announcements', school.token, { title: 'Staff meeting', body: 'At four', audience: 'STAFF' });
    const titles = async (token) => (await api('get', '/notifications/announcements', token).expect(200)).body.items.map((a) => a.title);
    expect(await titles(parent)).toContain('Bring geometry box');
    expect(await titles(parent)).not.toContain('Staff meeting');
    expect(await titles(teacher)).toContain('Staff meeting');
    expect(await titles(other.token)).toEqual([]);
  });

  it('marks only the signed in user messages as read', async () => {
    const before = await inboxOf(parent);
    expect(before.unread).toBeGreaterThan(0);
    await api('post', '/notifications/read', school.token).send({ ids: [before.items[0].id] }).expect(204);
    expect((await inboxOf(parent)).unread).toBe(before.unread);
    await api('post', '/notifications/read', parent).send({}).expect(204);
    expect((await inboxOf(parent)).unread).toBe(0);
  });

  it('keeps history inside its school', async () => {
    expect(await logOf('', other.token)).toEqual([]);
    const [row] = await logOf();
    expect((await api('post', '/notifications/cancel', other.token).send({ ids: [row.id] }).expect(200)).body.count).toBe(0);
    await api('get', '/notifications/log', parent).expect(403);
  });
});

describe('WhatsApp callbacks', () => {
  const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.TEST', status: 'delivered' }] } }] }] });
  const sign = (text) => `sha256=${createHmac('sha256', 'test-only-whatsapp-secret').update(text).digest('hex')}`;
  const post = (signature) => request(app).post('/api/v1/webhooks/whatsapp').set('Content-Type', 'application/json').set('X-Hub-Signature-256', signature).send(body);

  it('answers the ownership check only with the right token', async () => {
    const url = '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=42';
    expect((await request(app).get(`${url}&hub.verify_token=test-only-verify-token`).expect(200)).text).toBe('42');
    await request(app).get(`${url}&hub.verify_token=wrong`).expect(403);
  });

  it('accepts only signed reports and moves the right message forward', async () => {
    const [row] = await logOf();
    await withTenant(school.schoolId, (tx) =>
      tx.notification.update({ where: { id: row.id }, data: { channel: 'WHATSAPP', status: 'SENT', providerMessageId: 'wamid.TEST' } }),
    );
    await post('sha256=00').expect(401);
    await post(sign(body)).expect(200);
    const after = (await logOf()).find((r) => r.id === row.id);
    expect(after.status).toBe('DELIVERED');
    expect(after.deliveredAt).toBeTruthy();
  });
});
