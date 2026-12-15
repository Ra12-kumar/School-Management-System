import { env } from '../../config/env.js';
import { sha256, tenantToken } from '../../utils/crypto.js';
import * as repo from './auth.repository.js';

// Issuing a new link invalidates earlier ones. The token sits in the URL fragment,
// which browsers do not send to servers, so it stays out of access logs.
export async function issuePasswordLink(tx, schoolId, userId, hours) {
  const token = tenantToken(schoolId);
  const expiresAt = new Date(Date.now() + hours * 3_600_000);
  await repo.deletePasswordTokens(tx, schoolId, userId);
  await repo.createPasswordToken(tx, { schoolId, userId, tokenHash: sha256(token), expiresAt });
  return { url: `${env.APP_ORIGIN}/set-password#token=${token}`, expiresAt };
}
