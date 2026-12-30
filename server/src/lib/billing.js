// What a company owes for a plan, a renewal, an upgrade or more users. No gateway is involved: the result is an
// order the company pays by transfer and a platform admin confirms.
import { HttpError } from './errors.js';
import { systemQuery } from '../db/index.js';

export const ORDER_DAYS = 3; // how long a worked-out amount holds before the company has to ask again
const round2 = (n) => Math.round(n * 100) / 100;
const dayNum = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
// The same day one month or one year earlier (a period's first day, given its last).
// The same day one period earlier. A day the earlier month does not have (31 Dec → "31 Nov") is its last day, not the
// first of the next month, which would make the period a day short.
const back = (s, cycle) => {
  const [y, m, d] = s.split('-').map(Number);
  const [ty, tm] = cycle === 'yearly' ? [y - 1, m - 1] : [y, m - 2];
  return Date.UTC(ty, tm, Math.min(d, new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate())) / 864e5;
};

// A plan's price for a country: that country's own price, else the price for everywhere else.
export const priceFor = (plan, country) => plan?.prices?.[country] || plan?.prices?.default || null;

// What a plan costs per period and what one user beyond its own costs. `extra` is null when the plan sells none.
export function planCosts(plan, country, cycle) {
  const p = priceFor(plan, country);
  const unit = p ? (cycle === 'yearly' ? p.yearly : p.monthly) : null;
  if (unit == null) return null;
  const perUser = plan.price_model === 'per_user';
  let extra = cycle === 'yearly' ? p.extra_user_yearly : p.extra_user_monthly;
  if (extra == null && perUser) extra = unit; // priced per user: one more user costs the same as each of the others
  if (plan.max_users == null) extra = null;   // nothing to add to an unlimited plan
  // One WhatsApp number beyond the plan's own: null when the plan sells none.
  const number = (cycle === 'yearly' ? p.extra_number_yearly : p.extra_number_monthly) ?? null;
  return { currency: p.currency, base: perUser ? unit * (plan.max_users || 1) : unit, extra: extra ?? null, number };
}

// state: { plan_id, country, paid_until, today, paid_active, billing_cycle, extra_users }, dates as YYYY-MM-DD.
// ask:   { action: 'plan' | 'add_users' | 'add_numbers', plan_id, cycle, users, numbers }.
// Returns { kind, plan, cycle, users_qty, numbers_qty, currency, amount, lines } or throws a 400 the company can read.
// Extra WhatsApp numbers work like extra users. One difference: numbers the platform granted on a plan that sells
// none stay with the company at no charge; where the plan has a price for them, they are billed with each period.
export function quote(state, plans, ask) {
  const byId = new Map(plans.map((p) => [p.id, p]));
  const current = byId.get(state.plan_id) || null;
  const paid = Boolean(state.paid_active && current && state.billing_cycle);
  const fail = (msg) => { throw new HttpError(400, msg); };
  const need = (plan, cycle) => planCosts(plan, state.country, cycle) || fail('This plan has no price for your country');

  // Days left in the paid period over the days of the whole period.
  const left = paid ? Math.max(1, dayNum(state.paid_until) - dayNum(state.today) + 1) : 0;
  const whole = paid ? Math.max(left, dayNum(state.paid_until) - back(state.paid_until, state.billing_cycle)) : 0;

  if (ask.action === 'add_users') {
    if (!paid) fail('Subscribe to a plan first');
    const n = ask.users || 0;
    if (n < 1) fail('Invalid input');
    const cost = need(current, state.billing_cycle);
    if (cost.extra == null) fail('Extra users are not available on this plan');
    const full = cost.extra * n; const amount = round2(full * left / whole);
    return { kind: 'add_users', plan: current, cycle: state.billing_cycle, users_qty: n, numbers_qty: 0, currency: cost.currency, amount,
      lines: [{ k: 'extra_users', qty: n, unit: cost.extra, amount: round2(full) }, { k: 'prorate', days: left, of: whole, amount: round2(amount - full) }] };
  }
  if (ask.action === 'add_numbers') {
    if (!paid) fail('Subscribe to a plan first');
    const n = ask.numbers || 0;
    if (n < 1) fail('Invalid input');
    const cost = need(current, state.billing_cycle);
    if (cost.number == null) fail('Extra WhatsApp numbers are not available on this plan');
    const full = cost.number * n; const amount = round2(full * left / whole);
    return { kind: 'add_numbers', plan: current, cycle: state.billing_cycle, users_qty: 0, numbers_qty: n, currency: cost.currency, amount,
      lines: [{ k: 'extra_numbers', qty: n, unit: cost.number, amount: round2(full) }, { k: 'prorate', days: left, of: whole, amount: round2(amount - full) }] };
  }
  const held = state.extra_numbers || 0; // the extra numbers the company has today go on into the next period

  const plan = byId.get(ask.plan_id) || fail('Unknown plan');
  const extras = (cost, n) => { if (n > 0 && cost.extra == null) fail('Extra users are not available on this plan'); return n > 0 ? cost.extra * n : 0; };
  const numbers = (cost, m) => (m > 0 && cost.number != null ? cost.number * m : 0);
  const full = (kind, cycle, n, m = held) => {
    const cost = need(plan, cycle);
    if (m > held && cost.number == null) fail('Extra WhatsApp numbers are not available on this plan');
    const lines = [{ k: 'plan', name: plan.name, name_en: plan.name_en, cycle, amount: round2(cost.base) }];
    if (n > 0) lines.push({ k: 'extra_users', qty: n, unit: cost.extra, amount: round2(extras(cost, n)) });
    if (numbers(cost, m) > 0) lines.push({ k: 'extra_numbers', qty: m, unit: cost.number, amount: round2(numbers(cost, m)) });
    return { kind, plan, cycle, users_qty: n, numbers_qty: m, currency: cost.currency, amount: round2(cost.base + extras(cost, n) + numbers(cost, m)), lines };
  };

  // No paid period running (trial, ended, or never paid): a full first period, starting when the payment is confirmed.
  if (!paid) return full('subscribe', ask.cycle || 'monthly', ask.users ?? 0, ask.numbers ?? held);

  if (plan.id === current.id) return full('renew', ask.cycle || state.billing_cycle, ask.users ?? state.extra_users, ask.numbers ?? held);

  // Another plan in the middle of a period: the difference for the days left; the renewal date does not move.
  const now = need(current, state.billing_cycle); const next = need(plan, state.billing_cycle);
  if (now.currency !== next.currency) fail('This plan has no price for your country');
  const keep = next.extra == null ? 0 : state.extra_users; // extra users carry over where the new plan sells them
  const was = now.base + (now.extra == null ? 0 : now.extra * state.extra_users) + numbers(now, held); const will = next.base + extras(next, keep) + numbers(next, held);
  if (will <= was) {
    // A cheaper plan starts with the next period: it can be chosen as the renewal in the period's last week.
    if (left > 7) fail('A lower plan can be chosen when you renew, in the last week of your period');
    return full('renew', ask.cycle || state.billing_cycle, ask.users ?? keep, ask.numbers ?? held);
  }
  const amount = round2((will - was) * left / whole);
  return { kind: 'upgrade', plan, cycle: state.billing_cycle, users_qty: keep, numbers_qty: held, currency: next.currency, amount,
    lines: [{ k: 'plan', name: plan.name, name_en: plan.name_en, cycle: state.billing_cycle, amount: round2(will) },
      { k: 'credit', name: current.name, name_en: current.name_en, amount: round2(-was) },
      { k: 'prorate', days: left, of: whole, amount: round2(amount - (will - was)) }] };
}

// Where companies of a country send the money: that country's own methods when there are any, else the general ones.
export async function paymentMethods(country) {
  const all = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'payments'")).rows[0]?.value?.methods || [];
  const own = all.filter((m) => m.country === country);
  return own.length ? own : all.filter((m) => m.country === 'default');
}

// A confirmed payment changes the company: the plan, the paid-until date, the extra users.
export async function applyOrder(client, o) {
  const step = o.cycle === 'yearly' ? '1 year' : '1 month';
  if (o.kind === 'subscribe') {
    await client.query(`UPDATE tenants SET plan_id = $2, billing_cycle = $3, extra_users = $4, extra_numbers = $6, paid_until = (CURRENT_DATE + $5::interval)::date, requested_plan_id = NULL WHERE id = $1`,
      [o.tenant_id, o.plan_id, o.cycle, o.users_qty, step, o.numbers_qty || 0]);
  } else if (o.kind === 'renew') {
    await client.query(`UPDATE tenants SET plan_id = $2, billing_cycle = $3, extra_users = $4, extra_numbers = $6, paid_until = (GREATEST(paid_until, CURRENT_DATE) + $5::interval)::date, requested_plan_id = NULL WHERE id = $1`,
      [o.tenant_id, o.plan_id, o.cycle, o.users_qty, step, o.numbers_qty || 0]);
  } else if (o.kind === 'upgrade') {
    await client.query('UPDATE tenants SET plan_id = $2, extra_users = $3, extra_numbers = $4, requested_plan_id = NULL WHERE id = $1', [o.tenant_id, o.plan_id, o.users_qty, o.numbers_qty || 0]);
  } else if (o.kind === 'add_numbers') {
    await client.query('UPDATE tenants SET extra_numbers = extra_numbers + $2 WHERE id = $1', [o.tenant_id, o.numbers_qty]);
  } else {
    await client.query('UPDATE tenants SET extra_users = extra_users + $2 WHERE id = $1', [o.tenant_id, o.users_qty]);
  }
}

// Receipts arrive as base64 inside JSON. Only pictures and PDFs, recognised by their first bytes, not by the name.
export function readProof(file) {
  if (!file?.data) return null;
  const buf = Buffer.from(file.data, 'base64');
  if (!buf.length || buf.length > 1.5 * 1024 * 1024) throw new HttpError(400, 'The receipt file is too large');
  const hex = buf.subarray(0, 12).toString('hex');
  const type = hex.startsWith('ffd8ff') ? 'image/jpeg' : hex.startsWith('89504e47') ? 'image/png' : hex.startsWith('25504446') ? 'application/pdf'
    : (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') ? 'image/webp' : null;
  if (!type) throw new HttpError(400, 'The receipt must be a picture or a PDF');
  return { buf, type };
}
