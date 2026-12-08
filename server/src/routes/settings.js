import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { defaultStages } from '../lib/permissions.js';
import { getDistribution } from '../lib/distribution.js';
import { getAi } from '../lib/ai.js';
import { encrypt } from '../lib/crypto.js';

const router = Router();
const uuid = z.string().uuid();

// ---- Custom fields ----
const fieldSchema = z.object({
  entity: z.enum(['lead', 'contact']),
  label: z.string().trim().min(1).max(60),
  type: z.enum(['text', 'number', 'date', 'select', 'checkbox']),
  options: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
});

router.get('/custom-fields', async (req, res) => {
  const { rows } = await req.db((q) => q('SELECT id, entity, label, type, options, position FROM custom_fields ORDER BY entity, position, created_at'));
  res.json(rows);
});

router.post('/custom-fields', requirePermission('settings.manage'), async (req, res) => {
  const b = fieldSchema.parse(req.body);
  const { rows } = await req.db((q) => q(
    `INSERT INTO custom_fields (tenant_id, entity, label, type, options, position)
     VALUES ($1,$2,$3,$4,$5, COALESCE((SELECT max(position) + 1 FROM custom_fields WHERE entity = $2), 0)) RETURNING id`,
    [req.user.tenant_id, b.entity, b.label, b.type, JSON.stringify(b.type === 'select' ? b.options : [])]));
  res.status(201).json(rows[0]);
});

// The type cannot change once values exist; label and options can.
router.patch('/custom-fields/:id', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({ label: z.string().trim().min(1).max(60), options: z.array(z.string().trim().min(1).max(60)).max(50).default([]) }).parse(req.body);
  const { rows } = await req.db((q) => q(
    `UPDATE custom_fields SET label = $2, options = CASE WHEN type = 'select' THEN $3::jsonb ELSE options END WHERE id = $1 RETURNING id`,
    [uuid.parse(req.params.id), b.label, JSON.stringify(b.options)]));
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
});

router.delete('/custom-fields/:id', requirePermission('settings.manage'), async (req, res) => {
  const r = await req.db((q) => q('DELETE FROM custom_fields WHERE id = $1', [uuid.parse(req.params.id)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Pipelines ----
router.get('/pipelines', async (req, res) => {
  const data = await req.db(async (q) => {
    const pipelines = (await q('SELECT id, name, is_default FROM pipelines ORDER BY is_default DESC, created_at')).rows;
    const stages = (await q('SELECT id, pipeline_id, name, position, kind FROM stages ORDER BY position')).rows;
    return pipelines.map((p) => ({ ...p, stages: stages.filter((s) => s.pipeline_id === p.id) }));
  });
  res.json(data);
});

router.post('/pipelines', requirePermission('pipeline.manage'), async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1).max(60), lang: z.enum(['ar', 'en']).default('ar') }).parse(req.body);
  const row = await req.db(async (q) => {
    const p = (await q('INSERT INTO pipelines (tenant_id, name) VALUES ($1,$2) RETURNING id', [req.user.tenant_id, b.name])).rows[0];
    for (const [i, s] of defaultStages(b.lang).entries()) {
      await q('INSERT INTO stages (tenant_id, pipeline_id, name, position, kind) VALUES ($1,$2,$3,$4,$5)', [req.user.tenant_id, p.id, s.name, i, s.kind]);
    }
    return p;
  });
  res.status(201).json(row);
});

router.patch('/pipelines/:id', requirePermission('pipeline.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ name: z.string().trim().min(1).max(60).optional(), is_default: z.literal(true).optional() }).parse(req.body);
  const row = await req.db(async (q) => {
    const found = (await q('SELECT id FROM pipelines WHERE id = $1', [id])).rows[0];
    if (!found) return null;
    if (b.is_default) await q('UPDATE pipelines SET is_default = (id = $1)', [id]);
    if (b.name) await q('UPDATE pipelines SET name = $2 WHERE id = $1', [id, b.name]);
    return found;
  });
  if (!row) throw notFound();
  res.json(row);
});

router.delete('/pipelines/:id', requirePermission('pipeline.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  await req.db(async (q) => {
    const p = (await q('SELECT is_default FROM pipelines WHERE id = $1', [id])).rows[0];
    if (!p) throw notFound();
    if (p.is_default) throw new HttpError(409, 'The default pipeline cannot be deleted');
    const used = await q('SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE s.pipeline_id = $1 LIMIT 1', [id]);
    if (used.rowCount) throw new HttpError(409, 'Move or delete the deals in this pipeline first');
    await q('DELETE FROM pipelines WHERE id = $1', [id]);
  });
  res.status(204).end();
});

// ---- Lead distribution ----
router.get('/settings/distribution', async (req, res) => res.json(await req.db(getDistribution)));

router.put('/settings/distribution', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({
    mode: z.enum(['manual', 'auto']),
    method: z.enum(['round_robin', 'least_open']).default('round_robin'),
    pool: z.array(uuid).max(500).default([]),
    by_source: z.record(z.string().max(40), z.array(uuid).max(500)).default({}),
  }).parse(req.body);
  const saved = await req.db(async (q) => {
    // Keep only ids that are real users of this company.
    const known = new Set((await q('SELECT id FROM users')).rows.map((r) => r.id));
    const clean = (ids) => [...new Set(ids)].filter((id) => known.has(id));
    const value = { mode: b.mode, method: b.method, pool: clean(b.pool),
      by_source: Object.fromEntries(Object.entries(b.by_source).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v.length)) };
    await q(
      `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'distribution', $2)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(value)]);
    return value;
  });
  res.json(saved);
});

// ---- AI assistant (the company's own Claude key; never returned to the browser) ----
const aiView = (a) => ({ enabled: a.enabled, model: a.model, instructions: a.instructions, has_key: Boolean(a.key_enc), allowed: a.allowed });
router.get('/settings/ai', async (req, res) => res.json(aiView(await req.db(getAi))));

router.put('/settings/ai', requirePermission('integrations.manage'), async (req, res) => {
  const b = z.object({
    enabled: z.boolean(),
    model: z.string().trim().regex(/^claude-[a-z0-9.-]{3,60}$/, 'Unknown model name'),
    instructions: z.string().trim().max(8000).default(''),
    api_key: z.string().trim().min(20).max(300).optional(), // omitted = keep the stored key
  }).parse(req.body);
  const saved = await req.db(async (q) => {
    const cur = await getAi(q);
    if (!cur.allowed) throw new HttpError(402, 'The AI assistant is not included in your plan');
    const value = { enabled: b.enabled, model: b.model, instructions: b.instructions, key_enc: b.api_key ? encrypt(b.api_key) : cur.key_enc };
    if (value.enabled && !value.key_enc) throw new HttpError(400, 'Enter the API key first');
    await q(`INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'ai', $2)
             ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(value)]);
    return { ...value, allowed: true };
  });
  res.json(aiView(saved));
});

// ---- The company's own look inside the app: one of the built-in colour themes, and its logo ----
export const THEMES = ['teal', 'blue', 'indigo', 'purple', 'berry', 'orange', 'green', 'slate'];
router.get('/settings/branding', async (req, res) => {
  const v = (await req.db((q) => q("SELECT value FROM tenant_settings WHERE key = 'branding'"))).rows[0]?.value || {};
  res.json({ theme: THEMES.includes(v.theme) ? v.theme : 'teal', logo: v.logo || null });
});
router.put('/settings/branding', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({
    theme: z.enum(THEMES),
    logo: z.string().max(400000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The logo must be a PNG, JPG or WebP image').nullable().default(null),
  }).parse(req.body);
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'branding', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(b)]));
  res.json(b);
});

export default router;
