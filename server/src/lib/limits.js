import { HttpError } from './errors.js';

// Plan limits for the current tenant (q must be a tenant-scoped runner). NULL plan or NULL limit = unlimited.
export async function tenantPlan(q) {
  const { rows } = await q(
    `SELECT p.name, p.max_users + t.extra_users AS max_users, p.max_leads, p.features
       FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id`);
  return rows[0] || {};
}

export async function assertUserSlot(q) {
  const plan = await tenantPlan(q);
  if (plan.max_users == null) return;
  const { rows } = await q('SELECT count(*)::int AS n FROM users WHERE is_active');
  if (rows[0].n >= plan.max_users) throw new HttpError(402, 'User limit reached for your plan');
}

export async function assertLeadSlot(q) {
  const plan = await tenantPlan(q);
  if (plan.max_leads == null) return;
  const { rows } = await q('SELECT count(*)::int AS n FROM leads');
  if (rows[0].n >= plan.max_leads) throw new HttpError(402, 'Lead limit reached for your plan');
}
