// The door for a company's own website and other systems: POST /api/v1/leads with the company's key.
// A key can only add leads; it reads nothing. Accepts JSON and plain HTML form posts, from any site.
import crypto from 'node:crypto';
import express, { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { systemQuery } from '../db/index.js';
import { deliver } from '../lib/intake-pipeline.js';

const router = Router();
export const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');
const clip = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, n) || null : null);
const first = (b, names, n) => { for (const k of names) { const v = clip(b[k], n); if (v) return v; } return null; };

// Any website may post here: the key, not the origin, is what authorises.
router.use((req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' });
  if (req.method === 'OPTIONS') return res.status(204).end();
  return next();
});
router.use(express.urlencoded({ extended: false, limit: '100kb' }));

const keyOf = (req) => (req.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.get('x-api-key') || clip(req.query.key, 100) || clip(req.body?._key, 100) || '';
const limiter = rateLimit({
  windowMs: 60 * 1000, limit: Number(process.env.API_RATE_LIMIT || 60), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `k:${hashKey(keyOf(req) || ipKeyGenerator(req.ip)).slice(0, 24)}`, message: { error: 'Too many requests. Slow down and try again in a minute.' },
});

const log = (tenantId, keyId, status, result, summary) => systemQuery(
  `WITH ins AS (INSERT INTO api_requests (tenant_id, key_id, status, result, summary) VALUES ($1,$2,$3,$4,$5))
   DELETE FROM api_requests WHERE tenant_id = $1 AND id IN (SELECT id FROM api_requests WHERE tenant_id = $1 ORDER BY at DESC OFFSET 50)`,
  [tenantId, keyId, status, result, summary ? String(summary).slice(0, 200) : null]).catch((err) => console.warn(`api log failed: ${err.message}`));

router.post('/leads', limiter, async (req, res) => {
  const key = keyOf(req);
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  // A plain HTML form cannot read a JSON answer: with _redirect the visitor is sent on to the site's own thank-you page.
  const back = clip(b._redirect, 1000);
  const done = (status, body) => (back && /^https?:\/\//i.test(back) && status < 400 ? res.redirect(303, back) : res.status(status).json(body));

  const found = /^tlk_[a-f0-9]{40}$/.test(key) ? (await systemQuery(
    `SELECT k.id, k.tenant_id, k.mode, t.status,
            ((t.trial_ends_at IS NOT NULL OR t.paid_until IS NOT NULL) AND COALESCE(t.trial_ends_at, '-infinity') < now() AND COALESCE(t.paid_until::timestamptz, '-infinity') < now()) AS expired
       FROM api_keys k JOIN tenants t ON t.id = k.tenant_id WHERE k.key_hash = $1 AND k.revoked_at IS NULL`, [hashKey(key)])).rows[0] : null;
  if (!found) return res.status(401).json({ error: 'Unknown or revoked API key' });
  if (found.status !== 'active' || found.expired) { log(found.tenant_id, found.id, 403, 'refused', 'subscription not active'); return res.status(403).json({ error: 'This company\'s subscription is not active' }); }

  if (clip(b._hp, 200)) { log(found.tenant_id, found.id, 201, 'ignored', 'filled the hidden field'); return done(201, { result: 'received' }); } // a script, not a person
  const phone = first(b, ['phone', 'mobile', 'tel', 'whatsapp'], 40);
  const email = first(b, ['email', 'mail'], 160);
  const name = first(b, ['name', 'full_name', 'fullname'], 160) || [first(b, ['first_name'], 80), first(b, ['last_name'], 80)].filter(Boolean).join(' ') || null;
  if (!name && !phone && !email) { log(found.tenant_id, found.id, 400, 'refused', 'no name, phone or email'); return res.status(400).json({ error: 'Send at least one of: name, phone, email' }); }

  const company = first(b, ['company', 'organization'], 160);
  const message = first(b, ['message', 'notes', 'note', 'body', 'comment'], 5000);
  const m = {
    channel: 'api', name: name || phone || email, phone, email, company,
    body: [company && `Company: ${company}`, message].filter(Boolean).join('\n') || null,
    source_label: first(b, ['form', 'source', 'source_detail'], 200) || 'Website form',
    source_url: first(b, ['page_url', 'source_url', 'url'], 1000) || clip(req.get('referer'), 1000),
    sender_key: (phone || email || '').toLowerCase() || null,
    external_id: first(b, ['external_id', 'id'], 200),
  };
  try {
    const r = await deliver(found.tenant_id, found.mode, m);
    const result = r.result === 'lead' || r.result === 'note' ? 'pipeline' : r.result === 'duplicate' ? 'duplicate' : 'review';
    systemQuery('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [found.id]).catch(() => {});
    log(found.tenant_id, found.id, 201, result, m.name);
    return done(201, { result, id: r.id || null });
  } catch (err) {
    console.error(`api lead failed: ${err.message}`);
    log(found.tenant_id, found.id, 500, 'failed', m.name);
    return res.status(500).json({ error: 'Could not save the lead. Try again.' });
  }
});

export default router;
