import { forbidden } from '../utils/errors.js';

// `requires` and `schemas` on a middleware are read by scripts/gen-docs.js.
export const requirePermission = (key) =>
  Object.assign(
    (req, _res, next) => {
      if (!req.auth?.permissions.has(key)) return next(forbidden());
      next();
    },
    { requires: key },
  );

export const requireAnyPermission = (...keys) =>
  Object.assign(
    (req, _res, next) => {
      if (!keys.some((key) => req.auth?.permissions.has(key))) return next(forbidden());
      next();
    },
    { requires: keys.join(' or ') },
  );
