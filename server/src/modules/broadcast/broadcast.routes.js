// Contact details for writing to families from the sender's own WhatsApp, SMS or email app.
// Nothing is sent by the server. Admins may reach any class, a class teacher only their own.
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { withTenant } from '../../db/index.js';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { forbidden } from '../../utils/errors.js';
import { record } from '../audit/audit.service.js';
import { myClasses } from '../class-enrolment/classEnrolment.service.js';

// Digits with the country code, or null for a number that cannot be dialled.
export function dialable(phone) {
  const text = String(phone ?? '').trim();
  const digits = text.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return !text.startsWith('+') && digits.length === 10 ? `${env.DEFAULT_COUNTRY_CODE}${digits}` : digits;
}

async function allowedSections(auth, sectionId) {
  if (auth.permissions.has('students.manage')) return sectionId ? [sectionId] : null;
  const own = (await myClasses(auth)).items.map((c) => c.id);
  if (!own.length || (sectionId && !own.includes(sectionId))) throw forbidden('You can write only to the families of your own class');
  return sectionId ? [sectionId] : own;
}

const contact = (name, phone, email) => ({ name, phone: dialable(phone), email: email || null });

export const broadcastRoutes = Router();

broadcastRoutes.get('/recipients', requirePermission('students.read'), validate({ query: z.object({ sectionId: z.uuid().optional() }) }), async (req, res) => {
  const { auth } = req;
  const { schoolId } = auth;
  const { sectionId } = req.valid.query;
  const sections = await allowedSections(auth, sectionId);
  const items = await withTenant(schoolId, async (tx) => {
    const rows = await tx.enrollment.findMany({
      where: {
        schoolId, status: 'ENROLLED', academicYear: { isCurrent: true }, student: { status: 'ACTIVE' },
        ...(sections && { sectionId: { in: sections } }),
      },
      orderBy: [{ schoolClass: { sortOrder: 'asc' } }, { section: { name: 'asc' } }, { rollNo: 'asc' }],
      take: 2000,
      select: {
        rollNo: true,
        schoolClass: { select: { name: true } },
        section: { select: { name: true } },
        student: { select: { id: true, fullName: true, studentGuardians: { orderBy: { isPrimary: 'desc' } }, identity: { select: { mobile: true, email: true } } } },
      },
    });
    await record(tx, auth, { action: 'broadcast.contacts_viewed', entityType: 'school', entityId: schoolId, metadata: { sectionId, students: rows.length } });
    return rows.map(({ rollNo, schoolClass, section, student }) => {
      const guardians = student.studentGuardians;
      const primary = guardians.find((g) => g.phone || g.email) ?? guardians[0];
      return {
        id: student.id,
        fullName: student.fullName,
        className: `${schoolClass.name} ${section.name}`,
        rollNo,
        parent: contact(primary?.fullName, primary?.phone, primary?.email),
        student: contact(student.fullName, student.identity?.mobile, student.identity?.email),
      };
    });
  });
  res.json({ items });
});
