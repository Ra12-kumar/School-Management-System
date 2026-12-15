import { withTenant } from '../../db/index.js';
import { storage, newStorageKey } from '../../storage/index.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { formatNumber, nextNumber } from '../../utils/sequence.js';
import { record } from '../audit/audit.service.js';
import { ensureAccount } from '../users/accounts.js';

export const KINDS = {
  teacher: { model: 'teacher', label: 'Teacher', prefix: 'TCH', roleKey: 'teacher' },
  staff: { model: 'workingStaff', label: 'Staff member', prefix: 'STF', roleKey: 'staff' },
};

// A clear message for a subject that does not exist in this school.
export async function checkSpecialization(tx, auth, data) {
  const id = data.specializationId;
  if (id && !(await tx.subject.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } } }))) {
    throw badRequest('Choose a subject from your school');
  }
}

// Replaces the list of subjects a teacher can teach besides their specialisation.
export const setSubjects = (auth, teacherId, subjectIds) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    await find(tx, auth, 'teacher', teacherId);
    const ids = [...new Set(subjectIds)];
    if ((await tx.subject.count({ where: { schoolId, id: { in: ids } } })) !== ids.length) throw badRequest('Choose subjects from your school');
    await tx.teacherSubject.deleteMany({ where: { schoolId, teacherId } });
    await tx.teacherSubject.createMany({ data: ids.map((subjectId) => ({ schoolId, teacherId, subjectId })) });
    await record(tx, auth, { action: 'teacher.subjects_updated', entityType: 'teacher', entityId: teacherId, metadata: { count: ids.length } });
  });

export async function create(auth, kind, { createAccount, employeeId, ...data }) {
  const { model, prefix, roleKey } = KINDS[kind];
  try {
    return await withTenant(auth.schoolId, async (tx) => {
      await checkSpecialization(tx, auth, data);
      const code = employeeId || formatNumber(prefix, await nextNumber(tx, auth.schoolId, `employee-${prefix}`));
      let account = { userId: null, activation: null };
      if (createAccount) account = await ensureAccount(tx, auth, { ...data, roleKey });
      const row = await tx[model].create({ data: { ...data, employeeId: code, userId: account.userId, schoolId: auth.schoolId } });
      await record(tx, auth, { action: `${kind}.created`, entityType: kind, entityId: row.id });
      return { ...row, activation: account.activation };
    });
  } catch (err) {
    if (err.code === 'P2002') throw conflict('That employee ID or account is already in use');
    throw err;
  }
}

async function find(tx, auth, kind, id) {
  const row = await tx[KINDS[kind].model].findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } } });
  if (!row) throw notFound(KINDS[kind].label);
  return row;
}

export const createAccountFor = (auth, kind, id) =>
  withTenant(auth.schoolId, async (tx) => {
    const row = await find(tx, auth, kind, id);
    if (row.userId) throw conflict('This person already has a sign in account');
    const account = await ensureAccount(tx, auth, { ...row, roleKey: KINDS[kind].roleKey });
    await tx[KINDS[kind].model].update({ where: { id }, data: { userId: account.userId } });
    await record(tx, auth, { action: `${kind}.account_created`, entityType: kind, entityId: id });
    return { activation: account.activation };
  });

export async function setPhoto(auth, kind, id, file) {
  const key = newStorageKey(auth.schoolId, 'photos', file.extension);
  await withTenant(auth.schoolId, (tx) => find(tx, auth, kind, id));
  await storage.put(key, file.body, file.mimeType);
  const previous = await withTenant(auth.schoolId, async (tx) => {
    const row = await find(tx, auth, kind, id);
    await tx[KINDS[kind].model].update({ where: { id }, data: { photoKey: key } });
    await record(tx, auth, { action: `${kind}.photo_updated`, entityType: kind, entityId: id });
    return row.photoKey;
  });
  if (previous) await storage.delete(previous);
}

export async function getPhoto(auth, kind, id) {
  const row = await withTenant(auth.schoolId, (tx) => find(tx, auth, kind, id));
  if (!row.photoKey) throw notFound('Photograph');
  const extension = row.photoKey.split('.').pop();
  return { body: await storage.get(row.photoKey), mimeType: extension === 'jpg' ? 'image/jpeg' : `image/${extension}`, fileName: `photo.${extension}` };
}

export async function checkAssignment(tx, auth, data) {
  if (data.isClassTeacher && data.subjectId) throw badRequest('Record the class teacher as a separate assignment without a subject');
  if (!data.isClassTeacher && !data.subjectId) throw badRequest('Choose a subject, or mark this as the class teacher');
  if (data.subjectId) {
    const section = await tx.section.findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id: data.sectionId } } });
    const offered = section && (await tx.classSubject.findFirst({ where: { schoolId: auth.schoolId, classId: section.classId, subjectId: data.subjectId } }));
    if (!offered) throw badRequest('Add this subject to the class first');
  }
  return data;
}
