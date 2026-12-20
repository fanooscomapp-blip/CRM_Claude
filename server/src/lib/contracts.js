// Amounts due are created from each contract's billing cycle, a little ahead of today, so there is always a next
// one to show and remind about. Runs inside a company's own connection (q) or across all companies (systemQuery).
import { systemQuery } from '../db/index.js';

const MONTHS = `CASE c.billing_cycle WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'semiannual' THEN 6 WHEN 'yearly' THEN 12 END`;

export async function fillDues(q, contractId = null) {
  // One-off: a single amount on its date.
  await q(
    `INSERT INTO contract_dues (tenant_id, contract_id, due_date, amount)
     SELECT c.tenant_id, c.id, c.first_due, c.billing_amount FROM contracts c
      WHERE c.billing_cycle = 'once' AND c.status = 'active' AND c.billing_amount > 0 AND c.first_due IS NOT NULL AND ($1::uuid IS NULL OR c.id = $1)
     ON CONFLICT (contract_id, due_date) WHERE NOT manual DO NOTHING`, [contractId]);
  // Recurring: every period from the first date, up to one period (plus two months) past today, or the contract's end.
  await q(
    `INSERT INTO contract_dues (tenant_id, contract_id, due_date, amount)
     SELECT c.tenant_id, c.id, (c.first_due + make_interval(months => n * ${MONTHS}))::date, c.billing_amount
       FROM contracts c CROSS JOIN LATERAL generate_series(0, LEAST(600, GREATEST(0, (CURRENT_DATE - c.first_due) / (28 * ${MONTHS})) + 4)) n
      WHERE c.billing_cycle IN ('monthly', 'quarterly', 'semiannual', 'yearly') AND c.status = 'active' AND c.billing_amount > 0 AND c.first_due IS NOT NULL
        AND ($1::uuid IS NULL OR c.id = $1)
        AND (c.first_due + make_interval(months => n * ${MONTHS}))::date
            <= LEAST(COALESCE(c.end_date, 'infinity'::date), (CURRENT_DATE + make_interval(months => ${MONTHS}) + interval '60 days')::date)
     ON CONFLICT (contract_id, due_date) WHERE NOT manual DO NOTHING`, [contractId]);
}

// Tells the account owner (or whoever made the contract) about money coming due, and cover or contracts about to end.
export async function sendContractReminders() {
  await fillDues(systemQuery);
  const who = 'COALESCE(cu.owner_id, c.created_by)';
  const name = 'COALESCE(co.name, pc.name)';
  const from = `contracts c JOIN customers cu ON cu.id = c.customer_id LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id
    JOIN users u ON u.id = ${who} AND u.is_active`;
  await systemQuery(
    `WITH due AS (
       UPDATE contract_dues d SET reminded_at = now() FROM ${from}
        WHERE c.id = d.contract_id AND c.status = 'active' AND c.stage = 'signed' AND d.paid_at IS NULL AND NOT d.voided AND d.reminded_at IS NULL
          AND d.due_date <= CURRENT_DATE + 3 AND d.due_date > CURRENT_DATE - 30
       RETURNING d.tenant_id, ${who} AS user_id, ${name} || ' · ' || trim(to_char(d.amount, 'FM999,999,999,990.00')) || ' · ' || c.title AS title, d.due_date)
     INSERT INTO notifications (tenant_id, user_id, type, title, due_at) SELECT tenant_id, user_id, 'payment_due', title, due_date FROM due`);
  for (const [col, flag, type] of [['warranty_until', 'warranty_reminded_at', 'warranty_ending'], ['end_date', 'end_reminded_at', 'contract_ending']]) {
    await systemQuery(
      `WITH hit AS (
         UPDATE contracts c SET ${flag} = now() FROM customers cu LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id, users u
          WHERE cu.id = c.customer_id AND u.id = ${who} AND u.is_active AND c.status = 'active' AND c.stage = 'signed' AND c.${flag} IS NULL
            AND c.${col} BETWEEN CURRENT_DATE AND CURRENT_DATE + 30
         RETURNING c.tenant_id, ${who} AS user_id, ${name} || ' · ' || c.title AS title, c.${col} AS at)
       INSERT INTO notifications (tenant_id, user_id, type, title, due_at) SELECT tenant_id, user_id, '${type}', title, at FROM hit`);
  }
}
