// Creates .env with fresh random secrets. Never overwrites an existing value.
// Pass the owner connection string in NEON_OWNER_URL to derive DATABASE_URL and DIRECT_URL.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const envPath = fileURLToPath(new URL('.env', root));
const template = readFileSync(fileURLToPath(new URL('.env.example', root)), 'utf8');
const existing = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';

const current = Object.fromEntries(
  existing
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);

const appPassword = randomBytes(24).toString('base64url');
const generated = {
  JWT_ACCESS_SECRET: randomBytes(48).toString('base64url'),
  ENCRYPTION_KEY: randomBytes(32).toString('hex'),
};

const ownerUrl = process.env.NEON_OWNER_URL;
if (ownerUrl) {
  const direct = new URL(ownerUrl);
  direct.hostname = direct.hostname.replace('-pooler', '');
  const app = new URL(ownerUrl);
  app.username = 'school_app';
  app.password = appPassword;
  app.searchParams.delete('channel_binding');
  app.searchParams.set('connect_timeout', '15');
  direct.searchParams.delete('channel_binding');
  direct.searchParams.set('connect_timeout', '15');
  generated.DIRECT_URL = direct.toString();
  generated.DATABASE_URL = app.toString();
} else {
  const ownerPassword = randomBytes(24).toString('base64url');
  generated.DIRECT_URL = `postgresql://postgres:${ownerPassword}@localhost:5433/school_crm`;
  generated.DATABASE_URL = `postgresql://school_app:${appPassword}@localhost:5433/school_crm`;
}

const out = template
  .split(/\r?\n/)
  .map((line) => {
    const match = /^([A-Z_]+)=(.*)$/.exec(line);
    if (!match) return line;
    const [, key, fallback] = match;
    return `${key}=${current[key] || generated[key] || fallback}`;
  })
  .join('\n');

writeFileSync(envPath, out, { mode: 0o600 });
console.log('.env written. It is listed in .gitignore; do not commit it.');
