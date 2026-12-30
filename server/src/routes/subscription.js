// What a company sees about its own subscription, and asking for another plan. Open even after the period
// ended, so an expired company can still see where it stands and ask to continue.
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { systemQuery } from '../db/index.js';
import { sendMail } from '../lib/mailer.js';
import crypto from 'node:crypto';
import { notFound } from '../lib/errors.js';
import { quote, paymentMethods, readProof, ORDER_DAYS } from '../lib/billing.js';

const router = Router();
const PLAN = 'id, name, name_en, tagline, tagline_en, max_users, max_leads, features, price_model, prices, is_featured, trial_days, is_public, wa_numbers';

const ORDER = `id, ref, kind, plan_id, plan_name, cycle, users_qty, numbers_qty, currency, amount::float AS amount, lines, status, expires_at, payment_method, payment_ref,
  proof IS NOT NULL AS has_proof, note, created_at, submitted_at, decided_at, (status = 'awaiting_payment' AND expires_at < now()) AS expired`;
// Where the company stands today, in the shape the price calculation reads.
const stateOf = async (q) => (await q(
  `SELECT plan_id, country, to_char(paid_until, 'YYYY-MM-DD') AS paid_until, CURRENT_DATE::text AS today, COALESCE(paid_until >= CURRENT_DATE, false) AS paid_active,
          billing_cycle, extra_users, extra_numbers, trial_ends_at, paid_until AS paid_until_raw, requested_plan_id, requested_cycle, plan_requested_at FROM tenants`)).rows[0];
const allPlans = async (q, t) => (await q(`SELECT ${PLAN} FROM plans WHERE is_public OR id = $1 ORDER BY sort_order, created_at`, [t.plan_id])).rows;

router.get('/subscription', async (req, res) => {
  const out = await req.db(async (q) => {
    const t = await stateOf(q);
    const plans = await allPlans(q, t);
    const plan = plans.find((p) => p.id === t.plan_id) || null;
    const usage = (await q('SELECT (SELECT count(*)::int FROM users WHERE is_active) AS users, (SELECT count(*)::int FROM leads) AS leads, (SELECT count(*)::int FROM whatsapp_connections) AS numbers')).rows[0];
    const orders = (await q(`SELECT ${ORDER} FROM billing_orders ORDER BY created_at DESC LIMIT 20`)).rows;
    return {
      plan, plans: plans.filter((p) => p.is_public !== false), usage, country: t.country, trial_ends_at: t.trial_ends_at, paid_until: t.paid_until_raw,
      paid_active: t.paid_active, billing_cycle: t.billing_cycle, extra_users: t.extra_users,
      user_limit: plan?.max_users == null ? null : plan.max_users + t.extra_users,
      extra_numbers: t.extra_numbers, number_limit: (plan?.wa_numbers ?? 1) + t.extra_numbers,
      order: orders.find((o) => o.status === 'submitted' || (o.status === 'awaiting_payment' && !o.expired)) || null,
      orders: orders.filter((o) => ['paid', 'rejected'].includes(o.status)),
      request: t.requested_plan_id ? { plan_id: t.requested_plan_id, cycle: t.requested_cycle, at: t.plan_requested_at } : null,
    };
  });
  res.json({ ...out, methods: await paymentMethods(out.country), expired: Boolean(req.user.subscription_expired), can_request: req.can('settings.manage') });
});

// A company that signed up without a country chooses it once; after that only the platform team can change it,
// because the country decides the price.
router.post('/subscription/country', async (req, res) => {
  if (!req.can('settings.manage')) throw new HttpError(403, 'Forbidden');
  const { country } = z.object({ country: z.string().regex(/^[A-Z]{2}$/) }).parse(req.body);
  const r = await systemQuery('UPDATE tenants SET country = $2 WHERE id = $1 AND country IS NULL', [req.user.tenant_id, country]);
  if (!r.rowCount) throw new HttpError(409, 'The country is already set. Contact us to change it.');
  res.json({ country });
});

// ---- Orders: what is due, where to pay it, and the receipt ----
const askSchema = z.object({
  action: z.enum(['plan', 'add_users', 'add_numbers']), plan_id: z.string().uuid().optional(),
  cycle: z.enum(['monthly', 'yearly']).optional(), users: z.number().int().min(0).max(500).optional(), numbers: z.number().int().min(0).max(50).optional(),
});
const manage = (req) => { if (!req.can('settings.manage')) throw new HttpError(403, 'Forbidden'); };
const priced = async (q, ask) => { const t = await stateOf(q); return quote(t, await allPlans(q, t), ask); };
const shown = (r) => ({ kind: r.kind, plan_id: r.plan.id, plan_name: r.plan.name, cycle: r.cycle, users_qty: r.users_qty, numbers_qty: r.numbers_qty, currency: r.currency, amount: r.amount, lines: r.lines });

// The amount for a choice, without ordering anything: the page shows it while the company is still choosing.
router.post('/subscription/quote', async (req, res) => {
  manage(req);
  const ask = askSchema.parse(req.body);
  res.json(shown(await req.db((q) => priced(q, ask))));
});

router.post('/subscription/orders', async (req, res) => {
  manage(req);
  const ask = askSchema.parse(req.body);
  const row = await req.db(async (q) => {
    if ((await q("SELECT 1 FROM billing_orders WHERE status = 'submitted'")).rowCount) throw new HttpError(409, 'A payment is already under review');
    const r = await priced(q, ask);
    await q("UPDATE billing_orders SET status = 'cancelled' WHERE status = 'awaiting_payment'"); // one open order at a time
    const ref = `TL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    return (await q(
      `INSERT INTO billing_orders (tenant_id, ref, kind, plan_id, plan_name, cycle, users_qty, currency, amount, lines, expires_at, created_by, numbers_qty)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + $11::interval, $12, $13) RETURNING ${ORDER}`,
      [req.user.tenant_id, ref, r.kind, r.plan.id, r.plan.name, r.cycle, r.users_qty, r.currency, r.amount, JSON.stringify(r.lines), `${ORDER_DAYS} days`, req.user.id, r.numbers_qty || 0])).rows[0];
  });
  res.status(201).json(row);
});

// "I have transferred": the receipt picture or the transfer number (or both) goes to the platform team to check.
router.post('/subscription/orders/:id/submit', async (req, res) => {
  manage(req);
  const id = z.string().uuid().parse(req.params.id);
  const b = z.object({
    payment_method: z.string().trim().max(120).nullish(), payment_ref: z.string().trim().max(120).nullish(),
    proof: z.object({ data: z.string().max(2_100_000) }).nullish(),
  }).parse(req.body);
  const proof = readProof(b.proof);
  if (!proof && !b.payment_ref) throw new HttpError(400, 'Attach the transfer receipt or write the transfer number');
  const row = await req.db(async (q) => (await q(
    `UPDATE billing_orders SET status = 'submitted', submitted_at = now(), payment_method = $2, payment_ref = $3, proof = $4, proof_type = $5
      WHERE id = $1 AND status = 'awaiting_payment' AND expires_at >= now() RETURNING ${ORDER}`,
    [id, b.payment_method || null, b.payment_ref || null, proof?.buf || null, proof?.type || null])).rows[0]);
  if (!row) throw new HttpError(409, 'This order is no longer open. Start a new one.');
  systemQuery('SELECT email FROM platform_admins WHERE password_hash IS NOT NULL').then((a) => Promise.all(a.rows.map((x) => sendMail({
    to: x.email, subject: `Payment to confirm: ${req.user.tenant_name} · ${row.amount} ${row.currency} · ${row.ref}`,
    text: `Company: ${req.user.tenant_name}\nSent by: ${req.user.name} <${req.user.email}>\nOrder: ${row.ref} (${row.kind})\nAmount: ${row.amount} ${row.currency}\nTransfer number: ${row.payment_ref || '-'}\n\nCheck the receipt and confirm it from the platform page.`,
  })))).catch((err) => console.warn(`payment notice failed: ${err.message}`));
  res.json(row);
});

router.post('/subscription/orders/:id/cancel', async (req, res) => {
  manage(req);
  const id = z.string().uuid().parse(req.params.id);
  const r = await req.db((q) => q("UPDATE billing_orders SET status = 'cancelled' WHERE id = $1 AND status = 'awaiting_payment'", [id]));
  if (!r.rowCount) throw notFound();
  res.json({ ok: true });
});

router.get('/subscription/orders/:id/proof', async (req, res) => {
  manage(req);
  const id = z.string().uuid().parse(req.params.id);
  const row = (await req.db((q) => q('SELECT proof, proof_type FROM billing_orders WHERE id = $1 AND proof IS NOT NULL', [id]))).rows[0];
  if (!row) throw notFound();
  res.set({ 'Content-Type': row.proof_type, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }).send(row.proof);
});

router.post('/subscription/request', async (req, res) => {
  if (!req.can('settings.manage')) throw new HttpError(403, 'Forbidden');
  const b = z.object({ plan_id: z.string().uuid(), cycle: z.enum(['monthly', 'yearly']) }).parse(req.body);
  const plan = (await systemQuery('SELECT name FROM plans WHERE id = $1 AND is_public', [b.plan_id])).rows[0];
  if (!plan) throw new HttpError(400, 'Unknown plan');
  const { rows } = await systemQuery( // companies cannot write their own tenant row, so this goes through the system connection
    'UPDATE tenants SET requested_plan_id = $1, requested_cycle = $2, plan_requested_at = now() WHERE id = $3 RETURNING plan_requested_at', [b.plan_id, b.cycle, req.user.tenant_id]);
  // Tell the platform admins; the request is saved either way and shows in their company list.
  systemQuery('SELECT email FROM platform_admins WHERE password_hash IS NOT NULL').then((a) => Promise.all(a.rows.map((x) => sendMail({
    to: x.email, subject: `Plan request: ${req.user.tenant_name} wants ${plan.name}`,
    text: `Company: ${req.user.tenant_name}\nAsked by: ${req.user.name} <${req.user.email}>\nPlan: ${plan.name} (${b.cycle})\n\nActivate it from the platform page: set the plan and the paid-until date.`,
  })))).catch((err) => console.warn(`plan request notice failed: ${err.message}`));
  res.status(201).json({ plan_id: b.plan_id, cycle: b.cycle, at: rows[0].plan_requested_at });
});

export default router;
