import { Router } from 'express';
import { z } from 'zod';
import { pool, systemQuery } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { encrypt } from '../lib/crypto.js';
import { sendMail } from '../lib/mailer.js';

// Platform (super admin) API: approve/suspend companies, assign plans, manage plans.
// Every route here is behind requirePlatform and deliberately works across tenants.
const router = Router();
const uuid = z.string().uuid();

router.get('/tenants', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT t.id, t.name, t.status, t.plan_id, t.created_at,
            (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id AND u.is_active) AS users,
            (SELECT count(*)::int FROM leads l WHERE l.tenant_id = t.id) AS leads,
            (SELECT u.email FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at LIMIT 1) AS owner_email,
            (SELECT u.name FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at LIMIT 1) AS owner_name
       FROM tenants t ORDER BY (t.status = 'pending') DESC, t.created_at DESC`);
  res.json(rows);
});

router.patch('/tenants/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({
    status: z.enum(['pending', 'active', 'suspended']).optional(),
    plan_id: uuid.nullable().optional(),
  }).parse(req.body);
  try {
    const { rows } = await systemQuery(
      `UPDATE tenants SET status = COALESCE($2, status),
              plan_id = CASE WHEN $3::boolean THEN $4::uuid ELSE plan_id END
        WHERE id = $1 RETURNING id, status, plan_id`,
      [id, body.status ?? null, body.plan_id !== undefined, body.plan_id ?? null]);
    if (!rows[0]) throw notFound();
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown plan');
    throw err;
  }
});

const planSchema = z.object({
  name: z.string().trim().min(2).max(60),
  max_users: z.number().int().positive().nullable(),
  max_leads: z.number().int().positive().nullable(),
  features: z.object({ whatsapp: z.boolean(), meta: z.boolean(), ai: z.boolean().default(false) }),
  is_default: z.boolean().default(false),
});

router.get('/plans', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT p.id, p.name, p.max_users, p.max_leads, p.features, p.is_default,
            (SELECT count(*)::int FROM tenants t WHERE t.plan_id = p.id) AS tenants
       FROM plans p ORDER BY p.created_at`);
  res.json(rows);
});

const savePlan = async (id, body) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (body.is_default) await client.query('UPDATE plans SET is_default = false WHERE is_default');
    const params = [body.name, body.max_users, body.max_leads, JSON.stringify(body.features), body.is_default];
    const { rows } = id
      ? await client.query(
        `UPDATE plans SET name = $1, max_users = $2, max_leads = $3, features = $4, is_default = $5
          WHERE id = $6 RETURNING id`, [...params, id])
      : await client.query(
        'INSERT INTO plans (name, max_users, max_leads, features, is_default) VALUES ($1,$2,$3,$4,$5) RETURNING id', params);
    if (!rows[0]) throw notFound();
    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') throw new HttpError(409, 'Plan name already used');
    throw err;
  } finally {
    client.release();
  }
};

router.post('/plans', async (req, res) => res.status(201).json(await savePlan(null, planSchema.parse(req.body))));
router.patch('/plans/:id', async (req, res) => res.json(await savePlan(uuid.parse(req.params.id), planSchema.parse(req.body))));

// ---- Email (SMTP) used for invitations and password reset links ----
router.get('/settings/smtp', async (_req, res) => {
  const v = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'smtp'")).rows[0]?.value || {};
  res.json({ host: v.host || '', port: v.port || 587, user: v.user || '', from: v.from || '', has_password: Boolean(v.pass_enc) });
});

router.put('/settings/smtp', async (req, res) => {
  const b = z.object({
    host: z.string().trim().max(200), port: z.coerce.number().int().min(1).max(65535).default(587),
    user: z.string().trim().max(200).default(''), from: z.string().trim().max(200).default(''),
    password: z.string().max(500).optional(), // omitted = keep the stored one
  }).parse(req.body);
  const cur = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'smtp'")).rows[0]?.value || {};
  let passEnc = cur.pass_enc || null;
  if (b.password !== undefined) {
    try { passEnc = b.password ? encrypt(b.password) : null; }
    catch { throw new HttpError(400, 'ENCRYPTION_KEY is not set on the server'); }
  }
  const value = { host: b.host, port: b.port, user: b.user, from: b.from, pass_enc: passEnc };
  await systemQuery(
    `INSERT INTO platform_settings (key, value) VALUES ('smtp', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(value)]);
  res.json({ ok: true });
});

router.post('/settings/smtp/test', async (req, res) => {
  const { to } = z.object({ to: z.string().trim().email() }).parse(req.body);
  try {
    const sent = await sendMail({ to, subject: 'CRM email test', text: 'Email settings are working.' });
    if (!sent) throw new HttpError(400, 'Email is not configured');
    res.json({ ok: true });
  } catch (err) {
    if (err.status) throw err;
    throw new HttpError(400, `Email failed: ${String(err.message).slice(0, 200)}`);
  }
});

// ---- Meta app (WhatsApp): credentials for the webhook and, later, Embedded Signup ----
router.get('/settings/meta', async (_req, res) => {
  const v = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'meta'")).rows[0]?.value || {};
  res.json({ app_id: v.app_id || '', config_id: v.config_id || '', pages_config_id: v.pages_config_id || '', verify_token: v.verify_token || '', graph_version: v.graph_version || 'v27.0', has_secret: Boolean(v.app_secret_enc) });
});

router.put('/settings/meta', async (req, res) => {
  const b = z.object({
    app_id: z.string().trim().max(40).default(''), config_id: z.string().trim().max(40).default(''), pages_config_id: z.string().trim().max(40).default(''),
    verify_token: z.string().trim().max(200).default(''), app_secret: z.string().trim().max(200).optional(), // omitted = keep
    graph_version: z.string().trim().regex(/^v\d{1,3}\.\d$/).default('v27.0'),
  }).parse(req.body);
  const cur = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'meta'")).rows[0]?.value || {};
  let secretEnc = cur.app_secret_enc || null;
  if (b.app_secret !== undefined) {
    try { secretEnc = b.app_secret ? encrypt(b.app_secret) : null; }
    catch { throw new HttpError(400, 'ENCRYPTION_KEY is not set on the server'); }
  }
  const value = { app_id: b.app_id, config_id: b.config_id, pages_config_id: b.pages_config_id, verify_token: b.verify_token, graph_version: b.graph_version, app_secret_enc: secretEnc };
  await systemQuery(
    `INSERT INTO platform_settings (key, value) VALUES ('meta', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(value)]);
  res.json({ ok: true });
});

export default router;
