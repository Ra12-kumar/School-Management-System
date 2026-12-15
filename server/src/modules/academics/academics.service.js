import { badRequest } from '../../utils/errors.js';

// Exactly one year can be current.
export async function prepareYear(tx, auth, data, before) {
  const start = data.startDate ?? before?.startDate;
  const end = data.endDate ?? before?.endDate;
  if (end <= start) throw badRequest('The end date must be after the start date');
  if (data.isCurrent) {
    await tx.academicYear.updateMany({ where: { schoolId: auth.schoolId, isCurrent: true }, data: { isCurrent: false } });
  }
  return data;
}

export const currentYear = (tx, schoolId) => tx.academicYear.findFirst({ where: { schoolId, isCurrent: true } });
