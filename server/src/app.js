import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sep } from 'node:path';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env, isProduction } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { rateLimit } from './middleware/rateLimit.js';
import { originCheck } from './middleware/security.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { isConfigured as paymentsConfigured } from './modules/fees/fees.gateway.js';
import { webhookRoutes } from './modules/fees/fees.routes.js';
import { whatsappWebhook } from './modules/notifications/notifications.routes.js';
import { isAppPath, publicSite } from './public-site/routes.js';
import { invalidateOnWrite } from './cache/index.js';
import { announceChanges } from './realtime/index.js';
import { api } from './routes/index.js';

export const app = express();
app.set('trust proxy', env.TRUST_PROXY);
app.disable('x-powered-by');

app.use(pinoHttp({
  logger,
  genReqId: () => randomUUID(),
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
    res: (res) => ({ status: res.statusCode }),
  },
}));
// The payment window is loaded from the provider only when online payment is set up.
const checkout = paymentsConfigured()
  ? {
      scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
      frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
      connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
    }
  : {};
// Gallery files are fetched with the access token and shown from memory, hence blob:.
const media = { imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'] };
// Fonts and styles come from this server only. Inline styles are needed by the charts.
const assets = { styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'] };
app.use(helmet({ hsts: isProduction, contentSecurityPolicy: { directives: { upgradeInsecureRequests: isProduction ? [] : null, ...assets, ...media, ...checkout } } }));
app.use((_req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use('/health', healthRoutes);
app.use(publicSite);

app.use('/api', cors({ origin: env.APP_ORIGIN, credentials: true }), (_req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  next();
});
// Before the JSON parser: the signature is checked against the exact bytes received.
app.use('/api/v1/webhooks', rateLimit('api'), webhookRoutes, whatsappWebhook);
app.use('/api', rateLimit('api'), originCheck, express.json({ limit: '100kb' }), cookieParser());
app.use('/api/v1', invalidateOnWrite, announceChanges, api);
app.use('/api', notFoundHandler);

// In production the API also serves the built web app, so cookies stay same origin.
const webRoot = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(webRoot)) {
  // Only the web app is compressed. API replies are left alone.
  app.use(compression());
  // Files under assets have a content hash in their name, so they never change.
  const forever = (res, path) => path.includes(`${sep}assets${sep}`) && res.set('Cache-Control', 'public, max-age=31536000, immutable');
  app.use(express.static(webRoot, { index: false, maxAge: '1h', setHeaders: forever }));
  // The application is private and never indexed. An address it has no screen for is a real 404.
  app.get('/{*path}', (req, res) => res.status(isAppPath(req.path) ? 200 : 404).set('X-Robots-Tag', 'noindex, nofollow').sendFile('index.html', { root: webRoot }));
}

app.use(notFoundHandler);
app.use(errorHandler);
