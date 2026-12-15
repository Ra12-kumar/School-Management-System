import { withTenant } from '../../db/index.js';
import * as repo from './audit.repository.js';

// Call inside the same transaction as the change, so both commit or neither does.
// Never put passwords, tokens or other secrets in metadata.
export const record = (tx, actor, { action, entityType, entityId, metadata = {} }) =>
  repo.insert(tx, {
    schoolId: actor.schoolId,
    actorId: actor.userId ?? null,
    actorName: actor.fullName ?? null,
    ipAddress: actor.ip ?? null,
    action,
    entityType,
    entityId,
    metadata,
  });

export const list = (auth, query) => withTenant(auth.schoolId, (tx) => repo.list(tx, auth.schoolId, query));
