import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { logger } from '../config/logger.js';
import { AppError, isForeignKeyError } from '../utils/errors.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resource not found' } });
}

export function errorHandler(err, req, res, _next) {
  let status = 500;
  let body = { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.' };

  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message, details: err.details };
  } else if (err instanceof ZodError) {
    status = 422;
    body = {
      code: 'VALIDATION_FAILED',
      message: 'Check the highlighted fields',
      details: Object.fromEntries(err.issues.map((i) => [i.path.join('.'), i.message])),
    };
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    status = 409;
    body = { code: 'CONFLICT', message: 'That value is already in use' };
  } else if (isForeignKeyError(err)) {
    status = 422;
    body = { code: 'BAD_REFERENCE', message: 'A selected record does not exist or is still in use' };
  } else if (err.type === 'entity.too.large') {
    status = 413;
    body = { code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large' };
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    body = { code: 'BAD_JSON', message: 'Request body is not valid JSON' };
  } else if (err.status >= 400 && err.status < 500) {
    // A malformed address or body, rejected by Express itself. Not a fault on our side.
    status = err.status;
    body = { code: 'BAD_REQUEST', message: 'The request could not be read' };
  }

  if (status === 500) logger.error({ err, requestId: req.id }, 'unhandled error');
  res.status(status).json({ error: { ...body, requestId: req.id } });
}
