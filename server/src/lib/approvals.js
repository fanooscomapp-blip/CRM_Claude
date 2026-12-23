// Quote approvals. The company sets a rule (never, always, or past a discount / a total); a quote that falls under
// it must be approved by a manager above its author before it can be marked sent or accepted.
export const RULE_DEFAULT = { mode: 'off', discount_over: null, total_over: null };
export const getRule = async (q) => ({ ...RULE_DEFAULT, ...((await q("SELECT value FROM tenant_settings WHERE key = 'approvals'")).rows[0]?.value?.quotes || {}) });

// The highest discount on a quote: the one on the whole quote, or the largest on any line.
export const topDiscount = (items, discountPct) => Math.max(Number(discountPct) || 0, ...items.map((it) => Number(it.discount_pct) || 0));

// Everyone above a person, nearest first. Someone with nobody set above them has no one to ask, and so needs no
// approval: a company that wants a person's work approved gives that person a manager.
export async function managersOf(q, userId) {
  if (!userId) return [];
  const { rows } = await q(
    `WITH RECURSIVE up AS (
       SELECT u.manager_id AS id, 1 AS depth FROM users u WHERE u.id = $1
       UNION ALL SELECT m.manager_id, up.depth + 1 FROM up JOIN users m ON m.id = up.id WHERE up.id IS NOT NULL AND up.depth < 12)
     SELECT up.id, u.name, u.is_active FROM up JOIN users u ON u.id = up.id WHERE up.id IS NOT NULL ORDER BY up.depth`, [userId]);
  return rows;
}
// The same rule seen from the other side, as SQL: the ids of the people whose quotes and contracts the person in
// parameter `p` decides on, which is everyone below them.
export const decidesFor = (p) => `(WITH RECURSIVE below AS (SELECT u.id FROM users u WHERE u.manager_id = ${p} UNION SELECT u.id FROM users u JOIN below b ON u.manager_id = b.id)
  SELECT id FROM below)`;

// Where a quote stands: 'not_needed', 'needed' (ask, or ask again after a price change), 'pending', 'approved', 'rejected'.
export function approvalState(rule, quote, total, discount, hasManager) {
  const needed = hasManager && (rule.mode === 'always'
    || (rule.mode === 'rules' && ((rule.discount_over != null && discount > rule.discount_over) || (rule.total_over != null && total > rule.total_over))));
  if (!needed) return 'not_needed';
  if (quote.approval === 'approved') {
    // Approved at other numbers is not approved: what was signed off is the total and the discount of that moment.
    return Number(quote.approved_total) === Number(total) && Number(quote.approved_discount) === Number(discount) ? 'approved' : 'needed';
  }
  return quote.approval || 'needed';
}
