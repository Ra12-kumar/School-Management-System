// Applies migrations, creates or updates the restricted application role and syncs permissions.
// Uses DIRECT_URL (owner). Safe to run repeatedly.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '../src/modules/roles/permissions.catalog.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

const { DIRECT_URL, DATABASE_URL } = process.env;
if (!DIRECT_URL || !DATABASE_URL) throw new Error('DIRECT_URL and DATABASE_URL are required');

const appUrl = new URL(DATABASE_URL);
const appRole = decodeURIComponent(appUrl.username);
const appPassword = decodeURIComponent(appUrl.password);
if (!/^[a-z_][a-z0-9_]{0,62}$/.test(appRole)) throw new Error('DATABASE_URL user name must be a simple lower case identifier');
if (appRole === decodeURIComponent(new URL(DIRECT_URL).username)) {
  throw new Error('DATABASE_URL and DIRECT_URL must use different database roles');
}

const serverDir = fileURLToPath(new URL('..', import.meta.url));
const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], { cwd: serverDir, stdio: 'inherit', env: process.env });

const db = new PrismaClient({ datasourceUrl: DIRECT_URL });
try {
  const exists = await db.$queryRaw`SELECT 1 FROM pg_roles WHERE rolname = ${appRole}`;
  const template = exists.length ? 'ALTER ROLE %I WITH LOGIN PASSWORD %L' : 'CREATE ROLE %I WITH LOGIN PASSWORD %L';
  // format() quotes both values on the server.
  const [{ sql }] = await db.$queryRaw`SELECT format(${template}, ${appRole}::text, ${appPassword}::text) AS sql`;
  await db.$executeRawUnsafe(sql);

  const role = `"${appRole}"`;
  // Tenant tables are discovered, so a new table cannot be forgotten. Exceptions are listed here.
  const tables = (await db.$queryRaw`
    SELECT c.table_name::text AS name FROM information_schema.columns c
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND c.column_name = 'school_id' AND t.table_type = 'BASE TABLE'`).map((r) => r.name);
  // History the API may add to but never rewrite or erase.
  const appendOnly = ['audit_logs', 'admission_events', 'fee_payment_allocations', 'payment_refunds', 'salary_payments', 'gateway_events', 'attendance_corrections', 'student_remarks', 'communication_logs'];
  // Financial records may change status but are never deleted.
  const noDelete = ['student_attendance', 'student_fee_accounts', 'student_fee_obligations', 'fee_discounts', 'fee_payments', 'gateway_orders', 'notifications'];
  const revoke = (list, what) => {
    const present = list.filter((name) => tables.includes(name));
    return present.length ? [`REVOKE ${what} ON ${present.map((n) => `"${n}"`).join(', ')} FROM ${role}`] : [];
  };
  const grants = [
    `GRANT USAGE ON SCHEMA public TO ${role}`,
    `GRANT SELECT, INSERT, UPDATE ON schools TO ${role}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ${tables.map((n) => `"${n}"`).join(', ')} TO ${role}`,
    ...revoke(appendOnly, 'UPDATE, DELETE'),
    ...revoke(noDelete, 'DELETE'),
    `GRANT SELECT ON permissions TO ${role}`,
    `GRANT EXECUTE ON FUNCTION app_find_school_by_code(text) TO ${role}`,
    `GRANT EXECUTE ON FUNCTION app_active_school_ids() TO ${role}`,
    `GRANT EXECUTE ON FUNCTION app_school_of_message(text) TO ${role}`,
  ];
  for (const statement of grants) await db.$executeRawUnsafe(statement);

  for (const { key, module, description, adminOnly } of PERMISSIONS) {
    await db.permission.upsert({
      where: { key },
      create: { key, module, description, adminOnly },
      update: { module, description, adminOnly },
    });
  }
  console.log(`Database ready. Application role: ${appRole}. Permissions: ${PERMISSIONS.length}.`);
} finally {
  await db.$disconnect();
}
