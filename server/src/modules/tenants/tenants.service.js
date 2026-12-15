import { withTenant } from '../../db/index.js';
import { record } from '../audit/audit.service.js';
import * as repo from './tenants.repository.js';

export const getProfile = (auth) => withTenant(auth.schoolId, (tx) => repo.find(tx, auth.schoolId));

export const updateProfile = (auth, data) =>
  withTenant(auth.schoolId, async (tx) => {
    const school = await repo.update(tx, auth.schoolId, data);
    await record(tx, auth, { action: 'school.updated', entityType: 'school', entityId: auth.schoolId, metadata: { fields: Object.keys(data) } });
    return school;
  });

export const overview = (auth) =>
  withTenant(auth.schoolId, async (tx) => ({ usersByRole: await repo.userCounts(tx, auth.schoolId) }));
