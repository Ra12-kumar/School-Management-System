// One sender per outside channel. Each returns the provider's message id, or throws.
// A channel without credentials is reported as not configured and nothing is pretended.
import { createHmac, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

const post = async (url, options) => {
  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(15_000), ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Provider answered ${res.status}: ${data.error?.message ?? data.message ?? 'request refused'}`.slice(0, 300));
  return data;
};

let mailer;
const e164 = (phone) => (phone.startsWith('+') ? phone : `+${env.DEFAULT_COUNTRY_CODE}${phone.replace(/^0+/, '')}`);

export const providers = {
  EMAIL: {
    configured: () => Boolean(env.SMTP_URL && env.MAIL_FROM),
    async send({ recipient, subject, body }) {
      mailer ??= nodemailer.createTransport(env.SMTP_URL, { connectionTimeout: 10_000, socketTimeout: 15_000 });
      const info = await mailer.sendMail({ from: env.MAIL_FROM, to: recipient, subject, text: body });
      return info.messageId;
    },
  },
  SMS: {
    configured: () => Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM),
    async send({ recipient, body }) {
      const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const data = await post(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: e164(recipient), From: env.TWILIO_FROM, Body: body }),
      });
      return data.sid;
    },
  },
  WHATSAPP: {
    configured: () => Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID),
    // Messages a business starts must use a template that Meta has approved.
    async send({ recipient, providerName, parameters }) {
      if (!providerName) throw new Error('No approved WhatsApp template name is set for this message');
      const data = await post(`https://graph.facebook.com/v23.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
        headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: e164(recipient).slice(1),
          type: 'template',
          template: {
            name: providerName,
            language: { code: env.WHATSAPP_LANGUAGE },
            components: [{ type: 'body', parameters: parameters.map((text) => ({ type: 'text', text })) }],
          },
        }),
      });
      return data.messages?.[0]?.id;
    },
  },
};

export function verifyWhatsappSignature(rawBody, header) {
  if (!env.WHATSAPP_APP_SECRET || typeof header !== 'string') return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', env.WHATSAPP_APP_SECRET).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
