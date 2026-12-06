// Managing the keys other systems use to send leads in (Settings > Integrations > Other systems).
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { config } from '../lib/config.js';
import { hashKey } from './api-v1.js';

const router = Router();
const manage = requirePermission('integrations.manage');
const MAX_KEYS = 10;

router.get('/api-keys', manage, async (req, res) => {
  const base = config.publicUrl || `${req.protocol}://${req.get('host')}`;
  const out = await req.db(async (q) => ({
    keys: (await q('SELECT id, name, prefix, mode, created_at, last_used_at FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at')).rows,
    requests: (await q(`SELECT r.at, r.status, r.result, r.summary, k.name AS key_name FROM api_requests r LEFT JOIN api_keys k ON k.id = r.key_id ORDER BY r.at DESC LIMIT 20`)).rows,
  }));
  res.json({ endpoint: `${base}/api/v1/leads`, ...out });
});

// The key is returned once, here, and only its hash is kept.
router.post('/api-keys', manage, async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1).max(80), mode: z.enum(['review', 'pipeline']).default('review') }).parse(req.body);
  const key = `tlk_${crypto.randomBytes(20).toString('hex')}`;
  const row = await req.db(async (q) => {
    if ((await q('SELECT count(*)::int AS n FROM api_keys WHERE revoked_at IS NULL')).rows[0].n >= MAX_KEYS) throw new HttpError(400, 'Key limit reached. Revoke a key you no longer use.');
    return (await q(
      'INSERT INTO api_keys (tenant_id, name, prefix, key_hash, mode, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, prefix, mode, created_at, last_used_at',
      [req.user.tenant_id, b.name, key.slice(0, 10), hashKey(key), b.mode, req.user.id])).rows[0];
  });
  res.status(201).json({ ...row, key });
});

router.delete('/api-keys/:id', manage, async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const r = await req.db((q) => q('UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [id]));
  if (!r.rowCount) throw notFound();
  res.json({ ok: true });
});

export default router;
