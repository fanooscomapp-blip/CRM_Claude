import { companyLog } from './lib/events.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { config } from './lib/config.js';
import { requireAuth, requireAuthEvenExpired, requirePlatform } from './middleware/auth.js';
import subscriptionRoutes from './routes/subscription.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import crmRoutes from './routes/crm.js';
import webhookRoutes from './routes/webhooks.js';
import platformRoutes from './routes/platform.js';
import contactRoutes from './routes/contacts.js';
import settingsRoutes from './routes/settings.js';
import whatsappRoutes from './routes/whatsapp.js';
import quoteRoutes from './routes/quotes.js';
import intakeRoutes from './routes/intake.js';
import metaRoutes from './routes/meta.js';
import publicRoutes from './routes/public.js';
import apiV1Routes from './routes/api-v1.js';
import apiKeyRoutes from './routes/apikeys.js';
import customerRoutes from './routes/customers.js';
import contractRoutes from './routes/contracts.js';
import libraryRoutes, { publicLibrary } from './routes/library.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  // Attachments are fetched with the user's token and shown from blob: URLs, so those must be allowed for media only.
  app.use(helmet({
    // Meta's Embedded Signup opens a popup that reports back to this page, which "same-origin" would block.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: { directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'img-src': ["'self'", 'data:', 'blob:', 'https://www.facebook.com'],
      'media-src': ["'self'", 'blob:'],
      // Only Meta's SDK and Cloudflare's signup check may be loaded from elsewhere, and only they may be framed.
      'script-src': ["'self'", 'https://connect.facebook.net', 'https://challenges.cloudflare.com'],
      'connect-src': ["'self'", 'https://www.facebook.com', 'https://web.facebook.com', 'https://graph.facebook.com', 'https://connect.facebook.net'],
      'frame-src': ['https://www.facebook.com', 'https://web.facebook.com', 'https://challenges.cloudflare.com'],
    } },
  }));
  if (config.corsOrigin) app.use(cors({ origin: config.corsOrigin.split(',') }));
  // rawBody is kept so webhook signatures can be verified against the exact bytes Meta sent.
  app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', companyLog); // notes sign-ups of integrations, new users and payment steps in each company's log
  app.use('/api/webhooks', webhookRoutes);
  // Creating companies and asking for confirmation emails are the two things a script would hammer: a few per hour per address.
  const hourly = (limit) => rateLimit({ windowMs: 60 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
  app.use('/api/auth/register', hourly(Number(process.env.REGISTER_RATE_LIMIT || 5)));
  app.use('/api/auth/resend-verification', hourly(Number(process.env.REGISTER_RATE_LIMIT || 5)));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT || 100), skip: (req) => req.path === '/me' }), authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/v1', apiV1Routes); // other systems send leads in with a company key
  app.use('/api/platform', requirePlatform, platformRoutes);
  app.use('/api/subscription', requireAuthEvenExpired, (req, _res, next) => { req.url = `/subscription${req.url === '/' ? '' : req.url}`; next(); }, subscriptionRoutes);
  app.use('/api', requireAuth, userRoutes, crmRoutes, contactRoutes, settingsRoutes, whatsappRoutes, quoteRoutes, intakeRoutes, metaRoutes, apiKeyRoutes, customerRoutes, contractRoutes, libraryRoutes);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Links to library files that were sent to clients.
  app.use('/m', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false }), publicLibrary);

  const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    app.get('/{*any}', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Invalid input', details: err.issues });
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === '22P02') return res.status(400).json({ error: 'Invalid input' });
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });
  return app;
}
