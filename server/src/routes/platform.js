import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { newSecret, matchStep, otpauth, hashCode, newRecoveryCodes } from '../lib/totp.js';
import { supportSettings } from './public.js';
import { logEvent } from '../lib/events.js';
import { backupStatus } from '../lib/backups.js';
import { diskStatus } from '../lib/disk.js';
import { Router } from 'express';
import { z } from 'zod';
import { pool, systemQuery } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { sendMail } from '../lib/mailer.js';
import crypto from 'node:crypto';
import { sha256 } from '../lib/tokens.js';
import { config } from '../lib/config.js';
import { channelSettings } from '../lib/channels.js';
import { captchaSettings } from '../lib/captcha.js';
import { applyOrder } from '../lib/billing.js';

// Platform (super admin) API: approve/suspend companies, assign plans, manage plans.
// Every route here is behind requirePlatform and deliberately works across tenants.
const router = Router();
const uuid = z.string().uuid();

// Every change a platform admin makes is written down with who made it.
const audit = (req, action, target, detail) => systemQuery(
  'INSERT INTO platform_audit (admin_id, admin_email, action, target, detail) VALUES ($1,$2,$3,$4,$5)',
  [req.admin.id, req.admin.email, action, target || null, detail ? JSON.stringify(detail) : null]).catch((err) => console.warn(`audit failed: ${err.message}`));

const EXPIRED = `(t.paid_until IS NOT NULL OR t.trial_ends_at IS NOT NULL) AND COALESCE(t.paid_until >= CURRENT_DATE, false) = false AND COALESCE(t.trial_ends_at > now(), false) = false`;

// How the platform is doing at a glance.
router.get('/overview', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(*) FILTER (WHERE t.status = 'suspended')::int AS suspended,
            count(*) FILTER (WHERE t.status = 'active' AND NOT (${EXPIRED}))::int AS active,
            count(*) FILTER (WHERE t.status = 'active' AND t.paid_until IS NULL AND t.trial_ends_at > now())::int AS on_trial,
            (SELECT count(*)::int FROM billing_orders o WHERE o.status = 'submitted') AS payments_waiting,
            count(*) FILTER (WHERE t.status = 'active' AND ${EXPIRED})::int AS expired,
            count(*) FILTER (WHERE t.created_at > now() - interval '30 days')::int AS new_30d
       FROM tenants t`);
  res.json(rows[0]);
});

// Companies with what they use against what their plan allows.
router.get('/tenants', async (req, res) => {
  // With ?page the list is searched, filtered and cut into pages ({ items, total }); without it, everything comes back.
  const f = z.object({
    q: z.string().trim().max(80).optional(), state: z.enum(['pending', 'trial', 'paid', 'expired', 'suspended']).optional(),
    page: z.coerce.number().int().min(1).max(100000).optional(), size: z.coerce.number().int().min(5).max(200).default(25),
  }).parse(req.query);
  const where = `($1::text IS NULL OR t.name ILIKE '%' || $1 || '%' OR EXISTS (SELECT 1 FROM users su WHERE su.tenant_id = t.id AND (su.email ILIKE '%' || $1 || '%' OR su.name ILIKE '%' || $1 || '%')))
    AND ($2::text IS NULL OR CASE $2 WHEN 'pending' THEN t.status = 'pending' WHEN 'suspended' THEN t.status = 'suspended'
      WHEN 'expired' THEN t.status = 'active' AND (${EXPIRED})
      WHEN 'paid' THEN t.status = 'active' AND COALESCE(t.paid_until >= CURRENT_DATE, false)
      WHEN 'trial' THEN t.status = 'active' AND t.paid_until IS NULL AND t.trial_ends_at > now() END)`;
  const args = [f.q || null, f.state || null];
  const { rows } = await systemQuery(
    `SELECT t.id, t.name, t.status, t.plan_id, t.created_at, t.country, t.phone, t.trial_ends_at, t.paid_until, t.last_seen_at,
            t.requested_plan_id, t.requested_cycle, t.plan_requested_at,
            (${EXPIRED}) AS expired, p.max_users + t.extra_users AS max_users, p.max_leads, t.extra_users, t.billing_cycle, t.library_mb, t.wa_manual,
            t.extra_numbers, COALESCE(p.wa_numbers, 1) + t.extra_numbers AS wa_numbers, (SELECT count(*)::int FROM whatsapp_connections w WHERE w.tenant_id = t.id) AS wa_used,
            (SELECT COALESCE(sum(f.size), 0)::bigint FROM library_files f WHERE f.tenant_id = t.id) AS library_used,
            (SELECT count(*)::int FROM users u WHERE u.tenant_id = t.id AND u.is_active) AS users,
            (SELECT count(*)::int FROM leads l WHERE l.tenant_id = t.id) AS leads,
            (SELECT count(*)::int FROM messages m WHERE m.tenant_id = t.id AND m.created_at > now() - interval '30 days') AS messages_30d,
            (SELECT count(*)::int FROM intake_items i WHERE i.tenant_id = t.id AND i.created_at > now() - interval '30 days') AS intake_30d,
            (SELECT u.email FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at LIMIT 1) AS owner_email,
            (SELECT u.name FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at LIMIT 1) AS owner_name
       FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id WHERE ${where}
      ORDER BY (t.status = 'pending') DESC, t.created_at DESC, t.id ${f.page ? `LIMIT ${f.size} OFFSET ${(f.page - 1) * f.size}` : ''}`, args);
  if (!f.page) return res.json(rows);
  const total = (await systemQuery(`SELECT count(*)::int AS n FROM tenants t WHERE ${where}`, args)).rows[0].n;
  res.json({ items: rows, total, page: f.page, size: f.size });
});

// Everything about one company on one page: who signed up and how, what they use, what they connected, their people and their log.
router.get('/tenants/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const one = async (sql) => (await systemQuery(sql, [id])).rows[0];
  const company = await one(
    `SELECT t.id, t.name, t.status, t.created_at, t.country, t.phone, t.trial_ends_at, t.paid_until, t.last_seen_at, t.billing_cycle, t.extra_users, t.library_mb,
            (${EXPIRED}) AS expired, p.name AS plan_name, p.max_users + t.extra_users AS max_users, p.max_leads
       FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id WHERE t.id = $1`);
  if (!company) throw notFound();
  const owner = await one(
    `SELECT u.name, u.email, u.email_verify_pending, u.email_verified_at, u.last_login_at FROM users u WHERE u.tenant_id = $1 ORDER BY u.created_at LIMIT 1`);
  const signup = await one(`SELECT ip, detail, created_at FROM tenant_events WHERE tenant_id = $1 AND kind = 'signup' ORDER BY id LIMIT 1`);
  const stats = await one(
    `SELECT (SELECT count(*)::int FROM users WHERE tenant_id = $1 AND is_active) AS users,
            (SELECT count(*)::int FROM users WHERE tenant_id = $1 AND is_active AND invite_pending) AS users_invited,
            (SELECT count(*)::int FROM leads WHERE tenant_id = $1) AS leads,
            (SELECT count(*)::int FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.tenant_id = $1 AND s.kind = 'won') AS won,
            (SELECT count(*)::int FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.tenant_id = $1 AND s.kind = 'lost') AS lost,
            (SELECT count(*)::int FROM leads WHERE tenant_id = $1 AND created_at > now() - interval '30 days') AS leads_30d,
            (SELECT count(*)::int FROM contacts WHERE tenant_id = $1) AS contacts,
            (SELECT count(*)::int FROM customers WHERE tenant_id = $1 AND NOT is_prospect) AS customers,
            (SELECT count(*)::int FROM quotes WHERE tenant_id = $1) AS quotes,
            (SELECT count(*)::int FROM contracts WHERE tenant_id = $1) AS contracts,
            (SELECT count(*)::int FROM tasks WHERE tenant_id = $1) AS tasks,
            (SELECT count(*)::int FROM conversations WHERE tenant_id = $1) AS conversations,
            (SELECT count(*)::int FROM messages WHERE tenant_id = $1 AND created_at > now() - interval '30 days') AS messages_30d,
            (SELECT count(*)::int FROM intake_items WHERE tenant_id = $1 AND created_at > now() - interval '30 days') AS intake_30d,
            (SELECT COALESCE(sum(size), 0)::bigint FROM library_files WHERE tenant_id = $1) AS library_used,
            (SELECT count(*)::int FROM tenant_events WHERE tenant_id = $1 AND kind = 'login' AND created_at > now() - interval '30 days') AS logins_30d`);
  const wa = await one('SELECT mode, display_phone, verified_name, status, created_at FROM whatsapp_connections WHERE tenant_id = $1 LIMIT 1');
  const pages = (await systemQuery(
    `SELECT name, ig_username, leads_enabled, (comments_enabled OR ig_comments_enabled) AS comments, (messages_enabled OR ig_messages_enabled) AS messages, created_at
       FROM meta_pages WHERE tenant_id = $1 ORDER BY name`, [id])).rows;
  const settings = Object.fromEntries((await systemQuery(
    "SELECT key, value FROM tenant_settings WHERE tenant_id = $1 AND key IN ('email_intake', 'ai', 'branding', 'company', 'quote_template', 'contract_template')", [id])).rows.map((r) => [r.key, r.value]));
  const api = await one('SELECT count(*)::int AS keys, max(last_used_at) AS last_used FROM api_keys WHERE tenant_id = $1 AND revoked_at IS NULL');
  const users = (await systemQuery(
    `SELECT u.id, u.name, u.email, r.name AS role, u.is_active, u.invite_pending, u.email_verify_pending, u.last_login_at, u.created_at
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.tenant_id = $1 ORDER BY u.created_at`, [id])).rows;
  const kind = z.string().regex(/^[a-z_]{1,40}$/).optional().parse(req.query.kind);
  const events = (await systemQuery(
    `SELECT id, kind, actor, detail, ip, created_at FROM tenant_events WHERE tenant_id = $1 AND ($2::text IS NULL OR kind = $2)
        AND ($2::text IS NOT NULL OR kind <> 'login' OR $3::boolean) ORDER BY id DESC LIMIT 300`, [id, kind || null, req.query.logins === '1'])).rows;
  res.json({
    company, owner: owner ? { ...owner, email_verified: !owner.email_verify_pending } : null,
    signup: signup ? { at: signup.created_at, ip: signup.ip, ...(signup.detail || {}) } : null,
    stats,
    integrations: {
      whatsapp: wa ? { connected: true, mode: wa.mode, number: wa.display_phone, name: wa.verified_name, since: wa.created_at } : { connected: false },
      meta: { pages: pages.length, instagram: pages.filter((x) => x.ig_username).length, list: pages },
      email_intake: settings.email_intake?.enabled === true,
      ai: settings.ai?.enabled === true && Boolean(settings.ai.key_enc),
      api: { keys: api.keys, last_used: api.last_used },
      setup: { company: Boolean(settings.company), branding: Boolean(settings.branding), quote_template: Boolean(settings.quote_template), contract_template: Boolean(settings.contract_template) },
    },
    users, events,
  });
});

router.patch('/tenants/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
  const body = z.object({
    status: z.enum(['pending', 'active', 'suspended']).optional(),
    plan_id: uuid.nullable().optional(),
    trial_ends_at: day,   // null = no trial limit
    paid_until: day,      // null = not paid; with no trial date either, the company is not time-limited
    extra_users: z.number().int().min(0).max(5000).optional(),
    extra_numbers: z.number().int().min(0).max(100).optional(), // WhatsApp numbers on top of the plan's own
    billing_cycle: z.enum(['monthly', 'yearly']).optional(),
    wa_manual: z.boolean().optional(), // may this company enter a WhatsApp number's IDs and token by hand
    library_mb: z.number().int().min(0).max(102400).optional(), // how much the company's materials library may hold
    country: z.string().regex(/^[A-Z]{2}$/).nullable().optional(), // decides which price and which payment methods the company sees
  }).parse(req.body);
  try {
    const { rows } = await systemQuery(
      `UPDATE tenants SET status = COALESCE($2, status),
              plan_id = CASE WHEN $3::boolean THEN $4::uuid ELSE plan_id END,
              requested_plan_id = CASE WHEN $3::boolean THEN NULL ELSE requested_plan_id END, -- choosing a plan answers the company's request
              trial_ends_at = CASE WHEN $5::boolean THEN ($6::date + interval '1 day' - interval '1 second') ELSE trial_ends_at END,
              paid_until = CASE WHEN $7::boolean THEN $8::date ELSE paid_until END,
              extra_users = COALESCE($9, extra_users), extra_numbers = COALESCE($15, extra_numbers), library_mb = COALESCE($13, library_mb), wa_manual = COALESCE($14, wa_manual), country = CASE WHEN $11::boolean THEN $12 ELSE country END, billing_cycle = COALESCE($10, billing_cycle, CASE WHEN $7::boolean AND $8::date IS NOT NULL THEN 'monthly' END)
        WHERE id = $1 RETURNING id, name, status, plan_id, trial_ends_at, paid_until`,
      [id, body.status ?? null, body.plan_id !== undefined, body.plan_id ?? null,
        body.trial_ends_at !== undefined, body.trial_ends_at ?? null, body.paid_until !== undefined, body.paid_until ?? null, body.extra_users ?? null, body.billing_cycle ?? null, body.country !== undefined, body.country ?? null, body.library_mb ?? null, body.wa_manual ?? null, body.extra_numbers ?? null]);
    if (!rows[0]) throw notFound();
    audit(req, 'company.update', rows[0].name, body);
    logEvent(id, 'platform_update', { user: { name: req.admin.name, email: req.admin.email }, detail: body });
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown plan');
    throw err;
  }
});

const amount = z.number().min(0).max(1e9).nullable().default(null);
const price = z.object({ currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/), monthly: amount, yearly: amount, extra_user_monthly: amount, extra_user_yearly: amount,
  extra_number_monthly: amount, extra_number_yearly: amount }); // one more WhatsApp number; empty = the plan sells none
const planSchema = z.object({
  name: z.string().trim().min(2).max(60), name_en: z.string().trim().max(60).nullish(),
  tagline: z.string().trim().max(200).nullish(), tagline_en: z.string().trim().max(200).nullish(),
  max_users: z.number().int().positive().nullable(),
  max_leads: z.number().int().positive().nullable(),
  wa_numbers: z.number().int().min(1).max(100).default(1), // WhatsApp numbers the plan includes
  features: z.object({ whatsapp: z.boolean(), meta: z.boolean(), ai: z.boolean().default(false) }),
  is_default: z.boolean().default(false),
  // Prices per country code, plus "default" for every other country. A plan is flat-priced or priced per user.
  price_model: z.enum(['flat', 'per_user']).default('flat'),
  prices: z.record(z.string().regex(/^([A-Z]{2}|default)$/), price).default({}),
  is_public: z.boolean().default(false), is_featured: z.boolean().default(false),
  sort_order: z.number().int().min(0).max(999).default(0), trial_days: z.number().int().min(0).max(365).default(14),
});
const PLAN_COLS = 'p.id, p.name, p.name_en, p.tagline, p.tagline_en, p.max_users, p.max_leads, p.features, p.is_default, p.price_model, p.prices, p.is_public, p.is_featured, p.sort_order, p.trial_days, p.wa_numbers';

router.get('/plans', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT ${PLAN_COLS}, (SELECT count(*)::int FROM tenants t WHERE t.plan_id = p.id) AS tenants
       FROM plans p ORDER BY p.sort_order, p.created_at`);
  res.json(rows);
});

const savePlan = async (id, body) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (body.is_default) await client.query('UPDATE plans SET is_default = false WHERE is_default');
    const params = [body.name, body.max_users, body.max_leads, JSON.stringify(body.features), body.is_default, body.name_en || null, body.tagline || null, body.tagline_en || null,
      body.price_model, JSON.stringify(body.prices), body.is_public, body.is_featured, body.sort_order, body.trial_days, body.wa_numbers];
    const { rows } = id
      ? await client.query(
        `UPDATE plans SET name = $1, max_users = $2, max_leads = $3, features = $4, is_default = $5, name_en = $6, tagline = $7, tagline_en = $8,
                price_model = $9, prices = $10, is_public = $11, is_featured = $12, sort_order = $13, trial_days = $14, wa_numbers = $15
          WHERE id = $16 RETURNING id`, [...params, id])
      : await client.query(
        `INSERT INTO plans (name, max_users, max_leads, features, is_default, name_en, tagline, tagline_en, price_model, prices, is_public, is_featured, sort_order, trial_days, wa_numbers)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`, params);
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

router.post('/plans', async (req, res) => { const b = planSchema.parse(req.body); const r = await savePlan(null, b); audit(req, 'plan.create', b.name); res.status(201).json(r); });
router.patch('/plans/:id', async (req, res) => { const b = planSchema.parse(req.body); const r = await savePlan(uuid.parse(req.params.id), b); audit(req, 'plan.update', b.name); res.json(r); });
router.delete('/plans/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const used = (await systemQuery('SELECT count(*)::int AS n FROM tenants WHERE plan_id = $1', [id])).rows[0].n;
  if (used) throw new HttpError(409, 'Plan is in use');
  const { rows } = await systemQuery('DELETE FROM plans WHERE id = $1 RETURNING name', [id]);
  if (!rows[0]) throw notFound();
  audit(req, 'plan.delete', rows[0].name);
  res.status(204).end();
});

// ---- How new companies start ----
router.get('/settings/signup', async (_req, res) => res.json({ mode: (await systemQuery("SELECT value FROM platform_settings WHERE key = 'signup'")).rows[0]?.value?.mode || 'trial' }));
router.put('/settings/signup', async (req, res) => {
  const b = z.object({ mode: z.enum(['trial', 'approval']) }).parse(req.body);
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('signup', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(b)]);
  audit(req, 'signup.mode', b.mode);
  res.json(b);
});

// ---- "Are you a person?" check on signup (Cloudflare Turnstile): on once both keys are saved ----
router.get('/settings/captcha', async (_req, res) => { const c = await captchaSettings(); res.json({ site_key: c.site_key, has_secret: Boolean(c.secret_enc), on: c.on }); });
router.put('/settings/captcha', async (req, res) => {
  const b = z.object({ site_key: z.string().trim().max(200), secret: z.string().trim().max(500).optional() }).parse(req.body); // secret omitted = keep the stored one
  const cur = await captchaSettings();
  let secretEnc = cur.secret_enc;
  if (b.secret !== undefined) {
    try { secretEnc = b.secret ? encrypt(b.secret) : null; } catch { throw new HttpError(400, 'ENCRYPTION_KEY is not set on the server'); }
  }
  if (!b.site_key) secretEnc = null; // clearing the site key turns the check off
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('captcha', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ site_key: b.site_key, secret_enc: secretEnc })]);
  audit(req, 'captcha.update', b.site_key && secretEnc ? 'on' : 'off');
  res.json({ site_key: b.site_key, has_secret: Boolean(secretEnc), on: Boolean(b.site_key && secretEnc) });
});

// ---- Which Meta channels are open to every company (off = shown as "coming soon") ----
router.get('/settings/channels', async (_req, res) => res.json(await channelSettings()));
router.put('/settings/channels', async (req, res) => {
  const b = z.object({ whatsapp: z.boolean(), meta: z.boolean(), ig_comments: z.boolean().default(false), messages: z.boolean().default(false) }).parse(req.body);
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('channels', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(b)]);
  audit(req, 'channels.update', `whatsapp ${b.whatsapp ? 'open' : 'soon'}, facebook ${b.meta ? 'open' : 'soon'}, instagram comments ${b.ig_comments ? 'open' : 'soon'}, messages ${b.messages ? 'open' : 'soon'}`);
  res.json(b);
});

// ---- Off-server backups: when the last one ran and whether it went through ----
router.get('/backup', async (_req, res) => res.json(await backupStatus()));
// ---- The server's disk: how much room is left, and how big the database is ----
router.get('/disk', async (_req, res) => res.json(await diskStatus()));

// ---- Support: the WhatsApp number behind the floating help button ----
router.get('/settings/support', async (_req, res) => res.json(await supportSettings()));
router.put('/settings/support', async (req, res) => {
  // Digits only, with the country code: that is the form wa.me links take.
  const b = z.object({
    whatsapp: z.string().trim().transform((v) => v.replace(/[^\d]/g, '')).pipe(z.string().regex(/^(\d{8,15})?$/, 'Enter the number with its country code')),
    // The Meta Pixel on the public pages (landing, sign-up): digits only; empty = no pixel is loaded.
    pixel: z.string().trim().regex(/^(\d{8,20})?$/, 'The Pixel ID is a number').default(''),
  }).parse(req.body);
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('support', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(b)]);
  audit(req, 'support.update', b.whatsapp ? `+${b.whatsapp}` : 'off');
  res.json(b);
});

// ---- Where companies send their payments, per country ('default' = every other country) ----
const methodsSchema = z.object({ methods: z.array(z.object({
  country: z.string().regex(/^([A-Z]{2}|default)$/), title: z.string().trim().min(1).max(80), title_en: z.string().trim().max(80).nullish(),
  details: z.string().trim().min(1).max(600), details_en: z.string().trim().max(600).nullish(),
})).max(40) });
router.get('/settings/payments', async (_req, res) => res.json({ methods: [], ...((await systemQuery("SELECT value FROM platform_settings WHERE key = 'payments'")).rows[0]?.value || {}) }));
router.put('/settings/payments', async (req, res) => {
  const b = methodsSchema.parse(req.body);
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('payments', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(b)]);
  audit(req, 'payments.update', `${b.methods.length} method(s)`);
  res.json(b);
});

// ---- Payments companies sent, waiting to be checked ----
const ORDER_COLS = `o.id, o.ref, o.kind, o.plan_name, o.cycle, o.users_qty, o.numbers_qty, o.currency, o.amount::float AS amount, o.lines, o.status, o.expires_at, o.payment_method, o.payment_ref,
  o.proof IS NOT NULL AS has_proof, o.note, o.created_at, o.submitted_at, o.decided_at, o.decided_by, t.name AS company, t.country, u.name AS by_name, u.email AS by_email`;
router.get('/orders', async (req, res) => {
  const open = req.query.status !== 'done';
  const { rows } = await systemQuery(
    `SELECT ${ORDER_COLS} FROM billing_orders o JOIN tenants t ON t.id = o.tenant_id LEFT JOIN users u ON u.id = o.created_by
      WHERE ${open ? "(o.status = 'submitted' OR (o.status = 'awaiting_payment' AND o.expires_at >= now()))" : "o.status IN ('paid', 'rejected')"}
      ORDER BY (o.status = 'submitted') DESC, COALESCE(o.decided_at, o.submitted_at, o.created_at) DESC LIMIT 200`);
  res.json(rows);
});

router.get('/orders/:id/proof', async (req, res) => {
  const row = (await systemQuery('SELECT proof, proof_type FROM billing_orders WHERE id = $1 AND proof IS NOT NULL', [uuid.parse(req.params.id)])).rows[0];
  if (!row) throw notFound();
  res.set({ 'Content-Type': row.proof_type, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }).send(row.proof);
});

// Confirm (the money arrived: apply the change) or reject (with a reason the company reads).
router.post('/orders/:id/:verdict', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const verdict = z.enum(['confirm', 'reject']).parse(req.params.verdict);
  const { note } = z.object({ note: z.string().trim().max(300).nullish() }).parse(req.body || {});
  const client = await pool.connect();
  let o;
  try {
    await client.query('BEGIN');
    o = (await client.query("SELECT * FROM billing_orders WHERE id = $1 AND status IN ('submitted', 'awaiting_payment') FOR UPDATE", [id])).rows[0];
    if (!o) throw new HttpError(409, 'This order was already decided');
    if (verdict === 'confirm') await applyOrder(client, o);
    await client.query('UPDATE billing_orders SET status = $2, note = $3, decided_at = now(), decided_by = $4 WHERE id = $1', [id, verdict === 'confirm' ? 'paid' : 'rejected', note || null, req.admin.email]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  const who = (await systemQuery('SELECT u.email, t.name FROM tenants t LEFT JOIN users u ON u.id = $2 WHERE t.id = $1', [o.tenant_id, o.created_by])).rows[0];
  audit(req, `payment.${verdict}`, who?.name, { ref: o.ref, kind: o.kind, amount: Number(o.amount), currency: o.currency, note: note || undefined });
  logEvent(o.tenant_id, verdict === 'confirm' ? 'payment_confirmed' : 'payment_rejected', { user: { name: req.admin.name, email: req.admin.email }, detail: { ref: o.ref, amount: Number(o.amount), currency: o.currency } });
  if (who?.email) {
    sendMail({ to: who.email, ...(verdict === 'confirm'
      ? { subject: `تم تأكيد الدفع ${o.ref} · Payment confirmed`, text: `تم تأكيد دفعتك (${o.amount} ${o.currency}) وتفعيل طلبك.

Your payment ${o.ref} (${o.amount} ${o.currency}) was confirmed and your order is now active.` }
      : { subject: `تعذّر تأكيد الدفع ${o.ref} · Payment not confirmed`, text: `لم نتمكن من تأكيد دفعتك ${o.ref}.${note ? `
السبب: ${note}` : ''}

We could not confirm your payment ${o.ref}.${note ? `
Reason: ${note}` : ''}` }) })
      .catch((err) => console.warn(`payment mail failed: ${err.message}`));
  }
  res.json({ id, status: verdict === 'confirm' ? 'paid' : 'rejected' });
});

// ---- Two-step sign-in for the admin who is signed in ----
const mfaRow = async (id) => (await systemQuery('SELECT id, email, password_hash, totp_enabled, totp_secret_enc, totp_last_step, recovery_hashes FROM platform_admins WHERE id = $1', [id])).rows[0];
// A code from the app, or a recovery code (used up when it matches). Returns what to save, or null when wrong.
const checkCode = (a, code) => {
  const step = a.totp_secret_enc ? matchStep(decrypt(a.totp_secret_enc), code, a.totp_last_step) : null;
  if (step !== null) return { step, recovery: a.recovery_hashes || [] };
  const h = hashCode(code); const left = (a.recovery_hashes || []).filter((x) => x !== h);
  return left.length === (a.recovery_hashes || []).length ? null : { step: a.totp_last_step, recovery: left };
};
router.get('/mfa', async (req, res) => {
  const a = await mfaRow(req.admin.id);
  res.json({ enabled: a.totp_enabled, recovery_left: a.totp_enabled ? (a.recovery_hashes || []).length : 0 });
});
// Step 1 of switching it on: a new secret, shown as a QR code and as text. Nothing changes until a code proves the app has it.
router.post('/mfa/setup', async (req, res) => {
  const a = await mfaRow(req.admin.id);
  if (a.totp_enabled) throw new HttpError(409, 'Two-step sign-in is already on');
  const secret = newSecret();
  await systemQuery('UPDATE platform_admins SET totp_secret_enc = $2, totp_last_step = NULL WHERE id = $1', [a.id, encrypt(secret)]);
  const svg = await QRCode.toString(otpauth('TalentLink CRM', a.email, secret), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  res.json({ secret: secret.replace(/(.{4})/g, '$1 ').trim(), qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
});
// Step 2: the first code from the app switches it on and gives the recovery codes, shown this once.
router.post('/mfa/enable', async (req, res) => {
  const { code } = z.object({ code: z.string().trim().min(6).max(10) }).parse(req.body);
  const a = await mfaRow(req.admin.id);
  if (a.totp_enabled) throw new HttpError(409, 'Two-step sign-in is already on');
  if (!a.totp_secret_enc) throw new HttpError(400, 'Start the setup first');
  const step = matchStep(decrypt(a.totp_secret_enc), code, null);
  if (step === null) throw new HttpError(400, 'Wrong code');
  const { codes, hashes } = newRecoveryCodes();
  await systemQuery('UPDATE platform_admins SET totp_enabled = true, totp_last_step = $2, recovery_hashes = $3 WHERE id = $1', [a.id, step, JSON.stringify(hashes)]);
  audit(req, 'mfa.enable', a.email);
  res.json({ enabled: true, recovery_codes: codes });
});
// New recovery codes replace the old ones. Needs a current code.
router.post('/mfa/recovery', async (req, res) => {
  const { code } = z.object({ code: z.string().trim().min(6).max(20) }).parse(req.body);
  const a = await mfaRow(req.admin.id);
  if (!a.totp_enabled) throw new HttpError(400, 'Two-step sign-in is off');
  const ok = checkCode(a, code);
  if (!ok) throw new HttpError(400, 'Wrong code');
  const { codes, hashes } = newRecoveryCodes();
  await systemQuery('UPDATE platform_admins SET totp_last_step = $2, recovery_hashes = $3 WHERE id = $1', [a.id, ok.step, JSON.stringify(hashes)]);
  audit(req, 'mfa.recovery', a.email);
  res.json({ recovery_codes: codes });
});
// Switching it off needs the password and a code: a session left open on a screen is not enough.
router.post('/mfa/disable', async (req, res) => {
  const b = z.object({ password: z.string().max(200), code: z.string().trim().min(6).max(20) }).parse(req.body);
  const a = await mfaRow(req.admin.id);
  if (!a.totp_enabled) return res.json({ enabled: false });
  if (!a.password_hash || !(await bcrypt.compare(b.password, a.password_hash))) throw new HttpError(400, 'Wrong password');
  if (!checkCode(a, b.code)) throw new HttpError(400, 'Wrong code');
  await systemQuery("UPDATE platform_admins SET totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_hashes = '[]' WHERE id = $1", [a.id]);
  audit(req, 'mfa.disable', a.email);
  res.json({ enabled: false });
});
// Another admin lost their phone and their recovery codes: a colleague clears it, and they set it up again.
router.post('/admins/:id/mfa-reset', async (req, res) => {
  const id = uuid.parse(req.params.id);
  if (id === req.admin.id) throw new HttpError(400, 'Use your own security settings');
  const { rows } = await systemQuery("UPDATE platform_admins SET totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_hashes = '[]' WHERE id = $1 RETURNING email", [id]);
  if (!rows[0]) throw notFound();
  audit(req, 'mfa.reset', rows[0].email);
  res.json({ ok: true });
});

// ---- Platform admins ----
router.get('/admins', async (req, res) => {
  const { rows } = await systemQuery('SELECT id, name, email, created_at, password_hash IS NULL AS invite_pending, totp_enabled AS mfa FROM platform_admins ORDER BY created_at');
  res.json(rows.map((a) => ({ ...a, me: a.id === req.admin.id })));
});

// Invites another platform admin by email; they choose their own password from the link.
router.post('/admins', async (req, res) => {
  const b = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email() }).parse(req.body);
  const taken = await systemQuery('SELECT 1 FROM users WHERE lower(email) = $1 UNION ALL SELECT 1 FROM platform_admins WHERE lower(email) = $1', [b.email]);
  if (taken.rowCount) throw new HttpError(409, 'Email already registered');
  const token = crypto.randomBytes(32).toString('hex');
  await systemQuery(`INSERT INTO platform_admins (name, email, invite_hash, invite_expires_at) VALUES ($1,$2,$3, now() + interval '7 days')`, [b.name, b.email, sha256(token)]);
  const link = `${config.publicUrl || `${req.protocol}://${req.get('host')}`}/?admin_invite=${token}`;
  let sent = false;
  try { sent = await sendMail({ to: b.email, subject: 'Platform admin invitation', text: `You have been invited as a platform admin.\n\nOpen this link to choose your password (valid for 7 days):\n\n${link}` }); }
  catch (err) { console.error('admin invite email failed:', err.message); }
  audit(req, 'admin.invite', b.email);
  res.status(201).json({ sent, link: sent ? null : link }); // shown only when the email could not be sent
});

router.delete('/admins/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  if (id === req.admin.id) throw new HttpError(400, 'You cannot remove yourself');
  const { rows } = await systemQuery('DELETE FROM platform_admins WHERE id = $1 RETURNING email', [id]);
  if (!rows[0]) throw notFound();
  audit(req, 'admin.remove', rows[0].email);
  res.status(204).end();
});

router.get('/audit', async (_req, res) => res.json((await systemQuery('SELECT id, admin_email, action, target, detail, created_at FROM platform_audit ORDER BY id DESC LIMIT 200')).rows));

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
