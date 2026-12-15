import express, { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { pagination } from '../../utils/validation.js';
import { id, ids, optional, text } from '../common/schemas.js';
import { verifyWhatsappSignature } from './providers.js';
import * as service from './notifications.service.js';
import { CHANNELS, TEMPLATES } from './templates.js';

const channel = z.enum(CHANNELS);
const templateKey = z.enum(Object.keys(TEMPLATES));
const template = z.object({
  subject: optional(text(160)),
  body: text(1500),
  providerName: optional(text(80)),
  isActive: z.boolean().default(true),
  requiresApproval: z.boolean().default(false),
});
const selection = z.object({ ids: ids() });
const logQuery = z.object({
  ...pagination,
  status: z.enum(['PENDING_APPROVAL', 'QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'NOT_CONFIGURED', 'CANCELLED']).optional(),
  channel: channel.optional(),
});
const announcement = z.object({
  title: text(160),
  body: text(1000),
  audience: z.enum(['ALL', 'STAFF', 'PARENTS', 'STUDENTS', 'SECTION']),
  sectionId: optional(id),
});
const report = z.object({ subject: optional(text(80)), remarks: text(400), improvement: optional(text(400)) });
const studentParam = z.object({ studentId: z.uuid() });

const manage = requirePermission(service.MANAGE);
const reporters = requireAnyPermission(service.MANAGE, 'marks.enter', 'attendance.mark');

export const notificationRoutes = Router();

notificationRoutes.get('/', validate({ query: z.object(pagination) }), async (req, res) => {
  res.json(await service.inbox(req.auth, req.valid.query));
});
notificationRoutes.post('/read', validate({ body: z.object({ ids: ids().optional() }) }), async (req, res) => {
  await service.markRead(req.auth, req.valid.body.ids);
  res.status(204).end();
});
notificationRoutes.get('/log', manage, validate({ query: logQuery }), async (req, res) => {
  res.json(await service.log(req.auth, req.valid.query));
});
for (const [action, run] of [['approve', service.approve], ['cancel', service.cancel], ['retry', service.retry]]) {
  notificationRoutes.post(`/${action}`, manage, validate({ body: selection }), async (req, res) => {
    res.json(await run(req.auth, req.valid.body.ids));
  });
}
notificationRoutes.get('/templates', manage, async (req, res) => {
  res.json(await service.templates(req.auth));
});
notificationRoutes.post('/templates/preview', manage, validate({ body: z.object({ key: templateKey, body: text(1500) }) }), (req, res) => {
  res.json(service.preview(req.valid.body.key, req.valid.body.body));
});
notificationRoutes.put('/templates/:key/:channel', manage, validate({ params: z.object({ key: templateKey, channel }), body: template }), async (req, res) => {
  res.json(await service.saveTemplate(req.auth, req.valid.params.key, req.valid.params.channel, req.valid.body));
});
notificationRoutes.post('/fee-reminders', requireAnyPermission(service.MANAGE, 'fees.collect'), validate({ body: z.object({ studentIds: ids().optional() }) }), async (req, res) => {
  res.json(await service.feeReminders(req.auth, req.valid.body));
});
notificationRoutes.post('/progress-reports/:studentId', reporters, rateLimit('money', (req) => req.auth.userId), validate({ params: studentParam, body: report }), async (req, res) => {
  res.json(await service.progressReport(req.auth, req.valid.params.studentId, req.valid.body));
});
notificationRoutes.get('/announcements', async (req, res) => {
  res.json(await service.announcements(req.auth));
});
notificationRoutes.post('/announcements', reporters, validate({ body: announcement }), async (req, res) => {
  res.status(201).json(await service.announce(req.auth, req.valid.body));
});

// Meta calls these. GET proves ownership once; POST carries delivery reports, signed with the app secret.
export const whatsappWebhook = Router();
whatsappWebhook.get('/whatsapp', (req, res) => {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  if (mode !== 'subscribe' || !env.WHATSAPP_VERIFY_TOKEN || token !== env.WHATSAPP_VERIFY_TOKEN) return res.status(403).end();
  res.type('text/plain').send(String(challenge ?? '').slice(0, 200));
});
whatsappWebhook.post('/whatsapp', express.raw({ type: () => true, limit: '200kb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !verifyWhatsappSignature(req.body, req.get('x-hub-signature-256'))) return res.status(401).end();
  let event;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).end();
  }
  const statuses = event.entry?.flatMap((e) => e.changes?.flatMap((c) => c.value?.statuses ?? []) ?? []) ?? [];
  for (const status of statuses.slice(0, 100)) await service.whatsappStatus(status);
  res.status(200).end();
});
