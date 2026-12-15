import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The only way tenant data is reached. The setting is local to the transaction, so it is
// safe with transaction pooling. Without it, RLS returns no rows.
export function withTenant(schoolId, work, { timeout = 20_000 } = {}) {
  if (!UUID.test(schoolId ?? '')) throw new Error('withTenant requires a school id');
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.school_id', ${schoolId}, true)`;
      return work(tx);
    },
    { maxWait: 15_000, timeout },
  );
}

export async function findSchoolByCode(code) {
  const rows = await prisma.$queryRaw`SELECT id, status::text AS status FROM app_find_school_by_code(${code})`;
  return rows[0] ?? null;
}

export async function activeSchoolIds() {
  const rows = await prisma.$queryRaw`SELECT app_active_school_ids() AS id`;
  return rows.map((r) => r.id);
}

export async function findSchoolOfMessage(messageId) {
  const [row] = await prisma.$queryRaw`SELECT app_school_of_message(${messageId}) AS id`;
  return row?.id ?? null;
}

// Refuse to serve traffic with a database role that ignores tenant isolation.
export async function assertRestrictedRole() {
  const [row] = await prisma.$queryRaw`
    SELECT r.rolsuper OR r.rolbypassrls AS bypasses,
           pg_has_role(current_user, c.relowner, 'MEMBER') AS owns
    FROM pg_roles r, pg_class c
    WHERE r.rolname = current_user AND c.oid = 'public.users'::regclass`;
  if (row.bypasses || row.owns) {
    throw new Error('DATABASE_URL must use the restricted application role. Run `npm run db:setup`.');
  }
}
