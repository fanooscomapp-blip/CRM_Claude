import { Router } from 'express';
import crypto from 'node:crypto';
import { systemQuery } from '../db/index.js';
import { getMeta, processWebhook } from '../lib/whatsapp.js';
import { processPagesWebhook } from '../lib/meta-pages.js';

// Meta (WhatsApp / Lead Ads) webhook entry point - one URL for all tenants.
const router = Router();

router.get('/meta', async (req, res) => {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  const { verifyToken } = await getMeta();
  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return res.status(200).type('text/plain').send(String(challenge));
  }
  res.sendStatus(403);
});

router.post('/meta', async (req, res) => {
  const { appSecret } = await getMeta();
  if (!appSecret) { console.warn('meta webhook rejected: no App Secret is configured (super admin > Meta app)'); return res.sendStatus(503); }
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(req.rawBody || '').digest('hex');
  const given = String(req.headers['x-hub-signature-256'] || '');
  if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    console.warn(`meta webhook rejected: signature does not match the configured App Secret (${given ? 'signature present' : 'no signature header'})`);
    return res.sendStatus(401);
  }
  // Store first, then process: a processing error never loses the event, and Meta is not made to retry.
  const { rows } = await systemQuery('INSERT INTO webhook_events (provider, payload) VALUES ($1,$2) RETURNING id', ['meta', JSON.stringify(req.body)]);
  try {
    // Pages and Instagram (lead ads, comments) and WhatsApp share this URL; the payload says which it is.
    if (req.body?.object === 'page' || req.body?.object === 'instagram') await processPagesWebhook(req.body);
    else await processWebhook(req.body);
    console.log(`meta webhook processed: event ${rows[0].id}, field ${req.body?.entry?.[0]?.changes?.[0]?.field || '?'}`);
    await systemQuery('UPDATE webhook_events SET processed_at = now() WHERE id = $1', [rows[0].id]);
  } catch (err) {
    console.error('webhook processing failed:', err.message);
  }
  res.sendStatus(200);
});

export default router;
