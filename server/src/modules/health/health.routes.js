import { Router } from 'express';
import { prisma } from '../../db/index.js';
import { redis } from '../../middleware/rateLimit.js';

export const healthRoutes = Router();

healthRoutes.get('/', (_req, res) => res.json({ status: 'ok' }));

// Reports only up or down. No hosts, versions or error text.
healthRoutes.get('/ready', async (_req, res) => {
  const checks = {};
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'up';
  } catch {
    checks.database = 'down';
  }
  if (redis) checks.redis = redis.status === 'ready' ? 'up' : 'down';
  const ready = Object.values(checks).every((v) => v === 'up');
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable', checks });
});
