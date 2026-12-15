import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { Secret, TOTP } from 'otpauth';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { api, cookieOf, createMember, createSchool, PASSWORD, tokenFromLink } from './helpers.js';

const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
let school;
beforeAll(async () => {
  school = await createSchool('auth');
});
afterAll(() => owner.$disconnect());

const login = (email, password, extra) => api('post', '/auth/login').send({ schoolCode: school.code, email, password, ...extra });

describe('sign in', () => {
  it('accepts valid credentials and sets a strict http only cookie', async () => {
    const res = await login(school.email, PASSWORD).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Strict/);
    expect(res.body.refreshToken).toBeUndefined();
  });

  it('gives the same answer for a wrong password, unknown email and unknown school', async () => {
    const answers = [
      await login(school.email, 'wrong password here'),
      await login('nobody@example.test', PASSWORD),
      await api('post', '/auth/login').send({ schoolCode: 'no-such-school', email: school.email, password: PASSWORD }),
    ];
    expect(answers.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(new Set(answers.map((r) => r.body.error.message)).size).toBe(1);
  });

  it('stores Argon2id hashes', async () => {
    const user = await owner.user.findUnique({ where: { id: school.adminId } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('locks an account after five failures', async () => {
    const member = await createMember(school, [school.role.teacher]);
    for (let i = 0; i < 5; i += 1) await login(member.email, 'wrong password here').expect(401);
    await login(member.email, PASSWORD).expect(401);
    await owner.user.update({ where: { id: member.id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await login(member.email, PASSWORD).expect(200);
  });

  it('rate limits repeated attempts from one address', async () => {
    let last;
    for (let i = 0; i < 201; i += 1) {
      last = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.9').send({ schoolCode: 'none', email: `u${i}@example.test`, password: 'x' });
    }
    expect(last.status).toBe(429);
    expect(last.headers['retry-after']).toBeTruthy();
  });
});

describe('access tokens and sessions', () => {
  it('rejects missing, forged and expired tokens', async () => {
    await api('get', '/users').expect(401);
    const claims = { sid: school.adminId, school: school.schoolId };
    const options = { subject: school.adminId, issuer: 'school-crm', audience: 'school-crm-api' };
    await api('get', '/users', jwt.sign(claims, 'not-the-secret-not-the-secret-123456', options)).expect(401);
    const expired = jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_ACCESS_SECRET, options);
    const res = await api('get', '/users', expired).expect(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('rotates refresh tokens and ends the session when an old one returns', async () => {
    const first = await login(school.email, PASSWORD);
    const second = await api('post', '/auth/refresh').set('Cookie', cookieOf(first)).expect(200);
    expect(cookieOf(second)).not.toBe(cookieOf(first));
    await api('post', '/auth/refresh').set('Cookie', cookieOf(first)).expect(401);
    await api('post', '/auth/refresh').set('Cookie', cookieOf(second)).expect(401);
    await api('get', '/auth/me', second.body.accessToken).expect(401);
  });

  it('revokes the access token on logout', async () => {
    const res = await login(school.email, PASSWORD);
    await api('post', '/auth/logout').set('Cookie', cookieOf(res)).expect(204);
    await api('get', '/auth/me', res.body.accessToken).expect(401);
  });

  it('refuses cross site refresh attempts', async () => {
    const res = await login(school.email, PASSWORD);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieOf(res)).expect(403);
    await api('post', '/auth/refresh').set('Cookie', cookieOf(res)).set('Origin', 'https://attacker.example').expect(403);
  });

  it('signs out other sessions when the password changes', async () => {
    const member = await createMember(school, [school.role.teacher]);
    const other = await login(member.email, PASSWORD);
    await api('post', '/auth/change-password', member.token).send({ currentPassword: PASSWORD, newPassword: 'a brand new passphrase' }).expect(204);
    await api('get', '/auth/me', member.token).expect(200);
    await api('get', '/auth/me', other.body.accessToken).expect(401);
    await login(member.email, PASSWORD).expect(401);
    await login(member.email, 'a brand new passphrase').expect(200);
  });
});

describe('password links', () => {
  it('works once and is replaced by a newer link', async () => {
    const created = await api('post', '/users', school.token).send({ fullName: 'Link User', email: 'link@example.test', roleIds: [school.role.teacher] });
    const first = tokenFromLink(created.body.activation.url);
    const reissued = await api('post', `/users/${created.body.user.id}/password-link`, school.token).expect(201);
    const second = tokenFromLink(reissued.body.url);
    await api('post', '/auth/set-password').send({ token: first, password: PASSWORD }).expect(410);
    await api('post', '/auth/set-password').send({ token: second, password: PASSWORD }).expect(204);
    await api('post', '/auth/set-password').send({ token: second, password: PASSWORD }).expect(410);
  });

  it('does not reveal whether an account exists', async () => {
    const known = await api('post', '/auth/forgot-password').send({ schoolCode: school.code, email: school.email }).expect(202);
    const unknown = await api('post', '/auth/forgot-password').send({ schoolCode: school.code, email: 'nobody@example.test' }).expect(202);
    expect(known.body).toEqual(unknown.body);
  });
});

describe('two step verification', () => {
  it('requires a fresh code and accepts each recovery code once', async () => {
    const member = await createMember(school, [school.role.teacher]);
    const setup = await api('post', '/auth/mfa/setup', member.token).send({ password: PASSWORD }).expect(200);
    const totp = new TOTP({ secret: Secret.fromBase32(setup.body.secret) });
    const code = totp.generate();
    const enabled = await api('post', '/auth/mfa/enable', member.token).send({ code }).expect(200);
    const [recovery] = enabled.body.recoveryCodes;

    const missing = await login(member.email, PASSWORD).expect(401);
    expect(missing.body.error.code).toBe('MFA_REQUIRED');
    await login(member.email, PASSWORD, { code }).expect(401);
    await login(member.email, PASSWORD, { code: totp.generate({ timestamp: Date.now() + 30_000 }) }).expect(200);
    await login(member.email, PASSWORD, { code: recovery }).expect(200);
    await login(member.email, PASSWORD, { code: recovery }).expect(401);

    const stored = await owner.user.findUnique({ where: { id: member.id } });
    expect(stored.mfaSecretEnc).not.toContain(setup.body.secret);
  });
});

describe('input handling and health', () => {
  it('returns field errors and rejects oversized bodies', async () => {
    const invalid = await api('post', '/auth/register-school').send({ school: {}, admin: {} }).expect(422);
    expect(Object.keys(invalid.body.error.details)).toContain('admin.password');
    await api('post', '/auth/login').send({ pad: 'x'.repeat(200_000) }).expect(413);
  });

  it('reports health without infrastructure details', async () => {
    expect((await request(app).get('/health').expect(200)).body).toEqual({ status: 'ok' });
    expect((await request(app).get('/health/ready').expect(200)).body).toEqual({ status: 'ready', checks: { database: 'up' } });
  });
});
