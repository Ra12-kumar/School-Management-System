import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authorize.js';
import { sendFile, upload } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { badRequest } from '../../utils/errors.js';
import { pagination, uuidParam } from '../../utils/validation.js';
import { date, id, int, optional, patch, text } from '../common/schemas.js';
import * as service from './events.service.js';

const manage = requirePermission(service.MANAGE);
const audience = z.enum(service.AUDIENCES);
const event = z.object({
  type: z.enum(service.TYPES),
  title: text(160),
  description: optional(text(1500)),
  startsOn: date,
  endsOn: date.optional(),
  startTime: optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24 hour time')),
  audience: audience.default('ALL'),
  sectionId: optional(id),
  published: z.boolean().default(false),
  remindDays: int(0, 60).nullable().optional(),
});
const range = z.object({ from: date, to: date });
const listQuery = z.object({ from: date.optional(), to: date.optional(), type: z.enum(service.TYPES).optional() });
const galleryKind = z.enum(['PHOTO', 'POSTER', 'VIDEO', 'CAMPUS']);
const galleryQuery = z.object({ ...pagination, kind: galleryKind.optional(), eventId: id.optional(), locationId: id.optional() });
const mediaQuery = z.object({
  kind: galleryKind,
  title: text(160),
  eventId: id.optional(),
  locationId: id.optional(),
  audience: z.enum(['ALL', 'STAFF', 'PARENTS', 'STUDENTS']).default('ALL'),
});

export const eventRoutes = Router();
eventRoutes.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await service.list(req.auth, req.valid.query));
});
eventRoutes.get('/calendar', validate({ query: range }), async (req, res) => {
  const { from, to } = req.valid.query;
  if (to < from || to - from > 400 * 86_400_000) throw badRequest('Choose a range of up to 13 months');
  res.json(await service.calendar(req.auth, req.valid.query));
});
eventRoutes.post('/', manage, validate({ body: event }), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.valid.body));
});
eventRoutes.patch('/:id', manage, validate({ params: uuidParam, body: patch(event) }), async (req, res) => {
  res.json(await service.update(req.auth, req.valid.params.id, req.valid.body));
});
eventRoutes.delete('/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.remove(req.auth, req.valid.params.id);
  res.status(204).end();
});
eventRoutes.post('/:id/remind', manage, validate({ params: uuidParam }), async (req, res) => {
  res.json(await service.remind(req.auth, req.valid.params.id));
});

export const galleryRoutes = Router();
galleryRoutes.get('/', validate({ query: galleryQuery }), async (req, res) => {
  res.json(await service.gallery(req.auth, req.valid.query));
});
galleryRoutes.post('/', manage, validate({ query: mediaQuery }), upload({ images: true, video: true, maxBytes: 25 * 1024 * 1024 }), async (req, res) => {
  res.status(201).json(await service.addMedia(req.auth, req.valid.query, req.upload));
});
galleryRoutes.get('/:id/file', validate({ params: uuidParam }), async (req, res) => {
  sendFile(res, await service.mediaFile(req.auth, req.valid.params.id));
});
galleryRoutes.patch('/:id', manage, validate({ params: uuidParam, body: z.object({ published: z.boolean() }) }), async (req, res) => {
  await service.setPublished(req.auth, req.valid.params.id, req.valid.body.published);
  res.status(204).end();
});
galleryRoutes.delete('/:id', manage, validate({ params: uuidParam }), async (req, res) => {
  await service.removeMedia(req.auth, req.valid.params.id);
  res.status(204).end();
});
