import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app.js';

export const PASSWORD = 'correct horse battery';

// A distinct client address per call keeps unrelated tests out of each other's rate limits.
let address = 0;
export const nextIp = () => `10.${(address >> 16) & 255}.${(address >> 8) & 255}.${++address & 255}`;

export const api = (method, path, token) => {
  const req = request(app)[method](`/api/v1${path}`).set('X-Forwarded-For', nextIp()).set('X-Requested-With', 'school-crm');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

export const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('refresh_token='))?.split(';')[0];
export const tokenFromLink = (url) => url.split('#token=')[1];

export async function createSchool(label) {
  const code = `${label}-${randomUUID().slice(0, 8)}`;
  const email = 'admin@example.test';
  const res = await api('post', '/auth/register-school').send({
    school: { name: `${label} Public School`, code },
    admin: { fullName: `${label} Admin`, email, password: PASSWORD },
    acceptTerms: true,
  });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const token = res.body.accessToken;
  const me = (await api('get', '/auth/me', token)).body;
  const roles = (await api('get', '/roles', token)).body.items;
  return { code, email, token, cookie: cookieOf(res), adminId: me.id, schoolId: me.school.id, role: Object.fromEntries(roles.map((r) => [r.key, r.id])) };
}

export async function createMember(school, roleIds, email = `${randomUUID().slice(0, 8)}@example.test`) {
  const created = await api('post', '/users', school.token).send({ fullName: 'Test Member', email, roleIds });
  if (created.status !== 201) throw new Error(`create user failed: ${JSON.stringify(created.body)}`);
  await api('post', '/auth/set-password').send({ token: tokenFromLink(created.body.activation.url), password: PASSWORD }).expect(204);
  const login = await api('post', '/auth/login').send({ schoolCode: school.code, email, password: PASSWORD });
  return { id: created.body.user.id, email, token: login.body.accessToken, cookie: cookieOf(login) };
}
