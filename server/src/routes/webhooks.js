import { Router } from 'express';
import crypto from 'node:crypto';
import { systemQuery } from '../db/index.js';
import { config } from '../lib/config.js';

// Meta (WhatsApp / Lead Ads) webhook entry point - one URL for all tenants.
// Phase 1 only verifies and durably stores events; routing into conversations comes in phase 4.
const router = Router();

router.get('/meta', (req, res) => {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  if (mode === 'subscribe' && config.meta.verifyToken && token === config.meta.verifyToken) {
    return res.status(200).type('text/plain').send(String(challenge));
  }
  res.sendStatus(403);
});

router.post('/meta', async (req, res) => {
  if (!config.meta.appSecret) return res.sendStatus(503);
  const expected = 'sha256=' + crypto.createHmac('sha256', config.meta.appSecret).update(req.rawBody || '').digest('hex');
  const given = String(req.headers['x-hub-signature-256'] || '');
  if (given.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return res.sendStatus(401);
  }
  // The tenant is resolved from our own mapping of phone_number_id, never from the payload's claims alone.
  const phoneId = req.body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
  const tenant = phoneId
    ? (await systemQuery('SELECT tenant_id FROM whatsapp_connections WHERE phone_number_id = $1', [String(phoneId)])).rows[0]
    : null;
  await systemQuery('INSERT INTO webhook_events (provider, tenant_id, payload) VALUES ($1,$2,$3)',
    ['meta', tenant?.tenant_id ?? null, JSON.stringify(req.body)]);
  res.sendStatus(200);
});

export default router;
