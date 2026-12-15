import argon2 from 'argon2';

// OWASP recommended minimum for Argon2id.
const options = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password) => argon2.hash(password, options);

let dummy;
// Always spends the same work, so response time does not reveal whether an account exists.
export async function verifyPassword(hash, password) {
  dummy ??= hashPassword('timing-equaliser-value');
  const ok = await argon2.verify(hash ?? (await dummy), password);
  return Boolean(hash) && ok;
}
