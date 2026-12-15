import { RateLimiterMemory, RateLimiterRedis } from 'rate-limiter-flexible';
import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';

export const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false }) : null;
redis?.on('error', (err) => logger.warn({ err: err.message }, 'redis error'));

function limiter(keyPrefix, points, duration) {
  const options = { keyPrefix: `rl:${keyPrefix}`, points, duration };
  return redis
    ? new RateLimiterRedis({ ...options, storeClient: redis, insuranceLimiter: new RateLimiterMemory(options) })
    : new RateLimiterMemory(options);
}

const limits = {
  // IP limits are generous because a whole school often shares one public address.
  api: limiter('api', 1500, 60),
  loginIp: limiter('login-ip', 200, 15 * 60),
  loginAccount: limiter('login-account', 10, 15 * 60),
  register: limiter('register', 5, 60 * 60),
  recovery: limiter('recovery', 5, 15 * 60),
  sensitive: limiter('sensitive', 10, 15 * 60),
  // Keyed by user: a cashier records many payments in a row.
  money: limiter('money', 300, 15 * 60),
};

export const rateLimit =
  (name, keyOf = (req) => req.ip) =>
  async (req, res, next) => {
    try {
      await limits[name].consume(keyOf(req));
      next();
    } catch (rejection) {
      if (rejection instanceof Error) return next(rejection);
      res.set('Retry-After', String(Math.ceil(rejection.msBeforeNext / 1000)));
      next(new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.'));
    }
  };
