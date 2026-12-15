// Razorpay orders and webhooks, without an SDK. Nothing is marked paid until a signed webhook says so.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

export const isConfigured = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET);
export const publicKey = () => env.RAZORPAY_KEY_ID;

export async function createOrder({ amountPaise, receipt, notes }) {
  if (!isConfigured()) throw new AppError(409, 'NOT_CONFIGURED', 'Online payment is not set up');
  const credentials = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${credentials}` },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) throw new AppError(502, 'GATEWAY_ERROR', 'The payment provider did not accept the request. Try again.');
  return res.json();
}

export function verifySignature(rawBody, signature) {
  if (!env.RAZORPAY_WEBHOOK_SECRET || typeof signature !== 'string') return false;
  const expected = Buffer.from(createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex'));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
