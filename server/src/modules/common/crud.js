// Controller, service and repository shared by simple tenant owned reference data.
// Modules with workflow rules have their own files instead.
import { Router } from 'express';
import { z } from 'zod';
import { cached } from '../../cache/index.js';
import { withTenant } from '../../db/index.js';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { conflict, isForeignKeyError, notFound } from '../../utils/errors.js';
import { pagination, uuidParam } from '../../utils/validation.js';
import { record } from '../audit/audit.service.js';

const inUse = (err) => (isForeignKeyError(err) ? conflict('This is used by other records and cannot be deleted') : err);

export function crudRouter(config) {
  const { model, entity, label, read, manage, create, update, filters = {}, search = [], orderBy = { createdAt: 'desc' }, include, present = (r) => r } = config;
  const router = Router();
  const canRead = Array.isArray(read) ? requireAnyPermission(...read) : requirePermission(read);
  const listQuery = z.object({ ...pagination, pageSize: z.coerce.number().int().min(1).max(200).default(50), search: z.string().trim().max(100).optional(), ...filters });

  const find = async (tx, auth, id) => {
    const row = await tx[model].findUnique({ where: { schoolId_id: { schoolId: auth.schoolId, id } }, include });
    if (!row) throw notFound(label);
    return row;
  };
  const audit = (tx, auth, action, id, metadata) => record(tx, auth, { action: `${entity}.${action}`, entityType: entity, entityId: id, metadata });

  router.get('/', canRead, validate({ query: listQuery }), async (req, res) => {
    const { page, pageSize, search: term, ...rest } = req.valid.query;
    const wanted = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    const where = {
      // A module may turn a filter into a wider condition than plain equality.
      ...(config.filterWhere ? config.filterWhere(wanted) : wanted),
      ...(term && search.length && { OR: search.map((field) => ({ [field]: { contains: term, mode: 'insensitive' } })) }),
      schoolId: req.auth.schoolId,
    };
    const load = () =>
      withTenant(req.auth.schoolId, async (tx) => {
        const items = await tx[model].findMany({ where, include, orderBy, skip: (page - 1) * pageSize, take: pageSize });
        return { items: items.map(present), total: await tx[model].count({ where }), page, pageSize };
      });
    // Permission is checked above, so a cached list reaches only those who may read it.
    res.json(config.cache ? await cached(req.auth.schoolId, `${model}:${JSON.stringify(req.valid.query)}`, 60, load) : await load());
  });

  router.get('/:id', canRead, validate({ params: uuidParam }), async (req, res) => {
    res.json(present(await withTenant(req.auth.schoolId, (tx) => find(tx, req.auth, req.valid.params.id))));
  });

  if (create) {
    router.post('/', requirePermission(manage), validate({ body: create }), async (req, res) => {
      const { auth } = req;
      const row = await withTenant(auth.schoolId, async (tx) => {
        const data = config.prepare ? await config.prepare(tx, auth, req.valid.body, null) : req.valid.body;
        const made = await tx[model].create({ data: { ...data, schoolId: auth.schoolId } });
        await config.afterWrite?.(tx, auth, made, null);
        await audit(tx, auth, 'created', made.id);
        return find(tx, auth, made.id);
      });
      res.status(201).json(present(row));
    });
  }

  if (update) {
    router.patch('/:id', requirePermission(manage), validate({ params: uuidParam, body: update }), async (req, res) => {
      const { auth } = req;
      const { id } = req.valid.params;
      const row = await withTenant(auth.schoolId, async (tx) => {
        const before = await find(tx, auth, id);
        const data = config.prepare ? await config.prepare(tx, auth, req.valid.body, before) : req.valid.body;
        const saved = await tx[model].update({ where: { schoolId_id: { schoolId: auth.schoolId, id } }, data });
        await config.afterWrite?.(tx, auth, saved, before);
        await audit(tx, auth, 'updated', id, { fields: Object.keys(data) });
        return find(tx, auth, id);
      });
      res.json(present(row));
    });
  }

  if (config.remove !== false && manage) {
    router.delete('/:id', requirePermission(manage), validate({ params: uuidParam }), async (req, res) => {
      const { auth } = req;
      const { id } = req.valid.params;
      try {
        await withTenant(auth.schoolId, async (tx) => {
          const row = await find(tx, auth, id);
          await config.beforeRemove?.(tx, auth, row);
          await tx[model].delete({ where: { schoolId_id: { schoolId: auth.schoolId, id } } });
          await audit(tx, auth, 'deleted', id);
        });
      } catch (err) {
        throw inUse(err);
      }
      res.status(204).end();
    });
  }
  return router;
}
