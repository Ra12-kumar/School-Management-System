// Small cache for reference data that is read on most screens. Keys are always per school.
// With REDIS_URL it is shared between servers. Without it each process keeps its own copy,
// so another server may be up to one TTL behind.
import { logger } from '../config/logger.js';
import { redis } from '../middleware/rateLimit.js';

const memory = new Map();
const MAX_ENTRIES = 2000;

async function redisKey(schoolId, name) {
  const version = (await redis.get(`school:${schoolId}:v`)) ?? '0';
  return `school:${schoolId}:${version}:${name}`;
}

const loading = new Map();

// Requests that arrive while a value is being worked out wait for that one calculation.
export function shared(schoolId, name, seconds, load) {
  const key = `${schoolId}:${name}`;
  let running = loading.get(key);
  if (!running) {
    running = cached(schoolId, name, seconds, load).finally(() => loading.get(key) === running && loading.delete(key));
    loading.set(key, running);
  }
  return running;
}

export async function cached(schoolId, name, seconds, load) {
  if (redis) {
    try {
      const key = await redisKey(schoolId, name);
      const hit = await redis.get(key);
      if (hit) return JSON.parse(hit);
      const value = await load();
      await redis.set(key, JSON.stringify(value), 'EX', seconds);
      return value;
    } catch (err) {
      // The database remains the source of truth, so a cache fault is not a request fault.
      logger.warn({ err: err.message }, 'cache unavailable');
      return load();
    }
  }
  const key = `${schoolId}:${name}`;
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await load();
  if (memory.size >= MAX_ENTRIES) memory.clear();
  memory.set(key, { value, until: Date.now() + seconds * 1000 });
  return value;
}

export async function forget(schoolId) {
  // A calculation begun before the change must not answer requests made after it.
  for (const key of loading.keys()) if (key.startsWith(`${schoolId}:`)) loading.delete(key);
  for (const key of memory.keys()) if (key.startsWith(`${schoolId}:`)) memory.delete(key);
  if (redis) await redis.incr(`school:${schoolId}:v`).catch((err) => logger.warn({ err: err.message }, 'cache not cleared'));
}

// Writes under these paths change something that is cached.
const AFFECTS = new Set(['academics', 'school', 'timetables', 'teachers', 'assignments', 'students', 'admissions', 'locations', 'fees', 'attendance', 'exams', 'events', 'staff', 'users', 'class-enrolment']);

// Clears the school's entries after the change is committed and before the reply leaves.
export function invalidateOnWrite(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !AFFECTS.has(req.path.split('/')[1])) return next();
  const end = res.end.bind(res);
  res.end = (...args) => {
    if (req.auth && res.statusCode < 400) forget(req.auth.schoolId).finally(() => end(...args));
    else end(...args);
    return res;
  };
  next();
}
