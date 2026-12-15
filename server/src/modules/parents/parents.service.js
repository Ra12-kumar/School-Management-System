import { withTenant } from '../../db/index.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { ensureAccount } from '../users/accounts.js';

async function assertStudents(tx, schoolId, studentIds) {
  const found = await tx.student.count({ where: { schoolId, id: { in: studentIds } } });
  if (found !== studentIds.length) throw badRequest('One of the selected students does not exist');
}

// Creates the parent account if needed and adds links. Existing links are kept.
export async function linkParent(tx, auth, { email, fullName, phone, studentIds }) {
  const { schoolId } = auth;
  await assertStudents(tx, schoolId, studentIds);
  const account = await ensureAccount(tx, auth, { email, fullName, phone, roleKey: 'parent' });
  const parent = await tx.parentAccount.upsert({
    where: { schoolId_userId: { schoolId, userId: account.userId } },
    create: { schoolId, userId: account.userId, phone },
    update: {},
  });
  await tx.parentStudentLink.createMany({ data: studentIds.map((studentId) => ({ schoolId, parentId: parent.id, studentId })), skipDuplicates: true });
  await record(tx, auth, { action: 'parent.linked', entityType: 'parent', entityId: parent.id, metadata: { students: studentIds.length } });
  return { id: parent.id, activation: account.activation };
}

export const create = (auth, data) => withTenant(auth.schoolId, (tx) => linkParent(tx, auth, data));

const include = {
  user: { select: { fullName: true, email: true, status: true } },
  parentStudentLinks: { include: { student: { select: { id: true, fullName: true, studentCode: true } } } },
};
const present = ({ parentStudentLinks, ...p }) => ({ ...p, children: parentStudentLinks.map((l) => l.student) });

export const list = (auth, { page, pageSize, search }) =>
  withTenant(auth.schoolId, async (tx) => {
    const where = {
      schoolId: auth.schoolId,
      ...(search && { user: { OR: [{ fullName: { contains: search, mode: 'insensitive' } }, { email: { contains: search.toLowerCase() } }] } }),
    };
    const items = await tx.parentAccount.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize });
    return { items: items.map(present), total: await tx.parentAccount.count({ where }), page, pageSize };
  });

export const setLinks = (auth, id, { studentIds }) =>
  withTenant(auth.schoolId, async (tx) => {
    const { schoolId } = auth;
    if (!(await tx.parentAccount.findUnique({ where: { schoolId_id: { schoolId, id } } }))) throw notFound('Parent');
    if (studentIds.length) await assertStudents(tx, schoolId, studentIds);
    await tx.parentStudentLink.deleteMany({ where: { schoolId, parentId: id } });
    await tx.parentStudentLink.createMany({ data: studentIds.map((studentId) => ({ schoolId, parentId: id, studentId })) });
    await record(tx, auth, { action: 'parent.links_changed', entityType: 'parent', entityId: id, metadata: { students: studentIds.length } });
  });

const ownKey = (auth) => ({ schoolId_userId: { schoolId: auth.schoolId, userId: auth.userId } });

export const ownPreferences = (auth) => withTenant(auth.schoolId, (tx) => tx.parentAccount.findUnique({ where: ownKey(auth) }));

export const savePreferences = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    if (!(await tx.parentAccount.findUnique({ where: ownKey(auth) }))) throw notFound('Parent account');
    const saved = await tx.parentAccount.update({ where: ownKey(auth), data: { ...data, consentAt: new Date() } });
    // Consent history lives in the audit log.
    await record(tx, auth, { action: 'parent.consent_changed', entityType: 'parent', entityId: saved.id, metadata: data });
    return saved;
  });
