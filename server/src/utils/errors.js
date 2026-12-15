export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (message, details) => new AppError(422, 'VALIDATION_FAILED', message, details);
export const unauthorized = (message = 'Sign in required', code = 'UNAUTHENTICATED') => new AppError(401, code, message);
export const forbidden = (message = 'You do not have permission to do this') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (message) => new AppError(409, 'CONFLICT', message);

// PostgreSQL 18 reports ON DELETE RESTRICT as 23001, which Prisma 6 does not map to P2003.
export const isForeignKeyError = (err) => err?.code === 'P2003' || err?.code === 'P2014' || /violates RESTRICT setting of foreign key/.test(err?.message ?? '');
