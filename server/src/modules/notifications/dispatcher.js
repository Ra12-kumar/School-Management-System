import { logger } from '../../config/logger.js';
import { withTenant } from '../../db/index.js';
import { providers } from './providers.js';

const MAX_ATTEMPTS = 5;
// Wait after each failed attempt, in minutes.
const BACKOFF = [1, 5, 30, 120];
const STALE_MINUTES = 10;

const note = (tx, schoolId, notificationId, status, detail) =>
  tx.communicationLog.create({ data: { schoolId, notificationId, status, detail: detail?.slice(0, 300) } });

// Claiming marks rows SENDING so that two workers never send the same message.
async function claim(schoolId, limit) {
  return withTenant(schoolId, async (tx) => {
    const stale = new Date(Date.now() - STALE_MINUTES * 60_000);
    // A worker that died mid send leaves rows behind. They are not resent: the provider may have them.
    await tx.notification.updateMany({
      where: { schoolId, status: 'SENDING', nextAttemptAt: { lt: stale } },
      data: { status: 'FAILED', error: 'Sending was interrupted. Check the provider before resending.' },
    });
    const ids = await tx.$queryRaw`
      SELECT id FROM notifications WHERE school_id = ${schoolId}::uuid AND status = 'QUEUED' AND next_attempt_at <= now()
      ORDER BY next_attempt_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
    if (!ids.length) return [];
    const where = { schoolId, id: { in: ids.map((r) => r.id) } };
    await tx.notification.updateMany({ where, data: { status: 'SENDING', nextAttemptAt: new Date() } });
    const rows = await tx.notification.findMany({ where });
    const templates = await tx.notificationTemplate.findMany({ where: { schoolId, channel: 'WHATSAPP' } });
    return rows.map((r) => ({ ...r, providerName: templates.find((t) => t.key === r.templateKey)?.providerName }));
  });
}

async function finish(schoolId, row, data, detail) {
  await withTenant(schoolId, async (tx) => {
    await tx.notification.update({ where: { id: row.id }, data });
    await note(tx, schoolId, row.id, data.status, detail);
  });
}

// Sends what is due for one school. Safe to run from several processes.
export async function dispatch(schoolId, { limit = 50 } = {}) {
  const rows = await claim(schoolId, limit);
  for (const row of rows) {
    const provider = providers[row.channel];
    if (!provider?.configured()) {
      await finish(schoolId, row, { status: 'NOT_CONFIGURED', error: `${row.channel} is not set up` });
      continue;
    }
    const attempts = row.attempts + 1;
    try {
      const providerMessageId = await provider.send({ ...row, parameters: row.variables });
      await finish(schoolId, row, { status: 'SENT', attempts, providerMessageId, sentAt: new Date(), error: null });
    } catch (err) {
      logger.warn({ channel: row.channel, notification: row.id, err: err.message }, 'message not sent');
      const retry = attempts < MAX_ATTEMPTS;
      await finish(
        schoolId, row,
        {
          status: retry ? 'QUEUED' : 'FAILED', attempts, error: err.message.slice(0, 300),
          nextAttemptAt: new Date(Date.now() + (BACKOFF[attempts - 1] ?? BACKOFF.at(-1)) * 60_000),
        },
        err.message,
      );
    }
  }
  return rows.length;
}
