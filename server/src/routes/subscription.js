// What a company sees about its own subscription, and asking for another plan. Open even after the period
// ended, so an expired company can still see where it stands and ask to continue.
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { systemQuery } from '../db/index.js';
import { sendMail } from '../lib/mailer.js';

const router = Router();
const PLAN = 'id, name, name_en, tagline, tagline_en, max_users, max_leads, features, price_model, prices, is_featured, trial_days';

router.get('/subscription', async (req, res) => {
  const out = await req.db(async (q) => {
    const t = (await q('SELECT plan_id, country, trial_ends_at, paid_until, requested_plan_id, requested_cycle, plan_requested_at FROM tenants')).rows[0];
    const plan = t.plan_id ? (await q(`SELECT ${PLAN} FROM plans WHERE id = $1`, [t.plan_id])).rows[0] : null;
    const plans = (await q(`SELECT ${PLAN} FROM plans WHERE is_public ORDER BY sort_order, created_at`)).rows;
    const usage = (await q('SELECT (SELECT count(*)::int FROM users WHERE is_active) AS users, (SELECT count(*)::int FROM leads) AS leads')).rows[0];
    return {
      plan, plans, usage, country: t.country, trial_ends_at: t.trial_ends_at, paid_until: t.paid_until,
      request: t.requested_plan_id ? { plan_id: t.requested_plan_id, cycle: t.requested_cycle, at: t.plan_requested_at } : null,
    };
  });
  res.json({ ...out, expired: Boolean(req.user.subscription_expired), can_request: req.can('settings.manage') });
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
