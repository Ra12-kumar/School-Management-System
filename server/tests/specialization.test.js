// A teacher's subject specialisation: saved, listed, filtered and kept inside one school.
import { beforeAll, describe, expect, it } from 'vitest';
import { api, createSchool } from './helpers.js';

let school;
let other;
let maths;
let science;
let foreign;

const subject = async (s, code, name) => (await api('post', '/academics/subjects', s.token).send({ code, name }).expect(201)).body.id;
const teacher = (name, specializationId) => ({ fullName: `${name} Teacher`, email: `${name.toLowerCase()}@spec.test`, specializationId });
const add = (name, specializationId) => api('post', '/teachers', school.token).send(teacher(name, specializationId));
const list = async (query) => (await api('get', `/teachers${query}`, school.token).expect(200)).body;

beforeAll(async () => {
  school = await createSchool('spec');
  other = await createSchool('spec-other');
  maths = await subject(school, 'MAT', 'Maths');
  science = await subject(school, 'SCI', 'Science');
  foreign = await subject(other, 'MAT', 'Maths');
});

describe('teacher subject specialisation', () => {
  it('is saved, shown and counted by the subject filter', async () => {
    for (const [name, id] of [['Asha', maths], ['Binu', maths], ['Cyril', science], ['Dina', '']]) await add(name, id).expect(201);
    expect((await list('')).total).toBe(4);
    const filtered = await list(`?specializationId=${maths}`);
    expect(filtered.total).toBe(2);
    expect(filtered.items.map((t) => t.specialization.name)).toEqual(['Maths', 'Maths']);
    expect((await list(`?specializationId=${science}`)).total).toBe(1);
  });

  it('can be changed and cleared, and survives an edit of other fields', async () => {
    const [row] = (await list(`?specializationId=${science}`)).items;
    const patch = (body) => api('patch', `/teachers/${row.id}`, school.token).send(body).expect(200);
    expect((await patch({ phone: '9876543210' })).body.specialization.name).toBe('Science');
    expect((await patch({ specializationId: maths })).body.specialization.name).toBe('Maths');
    expect((await patch({ specializationId: '' })).body.specialization).toBeNull();
  });

  it('refuses a subject of another school and keeps a subject that is in use', async () => {
    await add('Esha', foreign).expect(422);
    const [row] = (await list(`?specializationId=${maths}`)).items;
    await api('patch', `/teachers/${row.id}`, school.token).send({ specializationId: foreign }).expect(422);
    await api('delete', `/academics/subjects/${maths}`, school.token).expect(409);
  });
});
