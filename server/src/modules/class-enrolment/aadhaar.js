// Aadhaar numbers are encrypted at rest, matched by a keyed digest and only ever shown masked.
import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';
import { encrypt } from '../../utils/crypto.js';

// A plain hash of 12 digits could be reversed by trying them all, so the digest needs the key.
export const aadhaarDigest = (schoolId, number) =>
  createHmac('sha256', Buffer.from(env.ENCRYPTION_KEY, 'hex')).update(`aadhaar:${schoolId}:${number}`).digest('hex');

export const protectAadhaar = (schoolId, number) => ({
  aadhaarEncrypted: encrypt(number),
  aadhaarLast4: number.slice(-4),
  aadhaarHash: aadhaarDigest(schoolId, number),
});

export const maskAadhaar = (last4) => (last4 ? `XXXX XXXX ${last4}` : null);
