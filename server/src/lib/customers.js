// A customer is the account behind won deals: the contact's company when there is one, otherwise the person.
export const LOST_REASONS = ['price', 'competitor', 'unqualified', 'no_response', 'no_budget', 'timing', 'other'];

// Make sure the contact's company (or the contact) has an account. Returns { id, created }.
// `prospect` opens the account ahead of a win (documents, legal details, a contract in the making): it stays out of the
// customers list until a deal is won or a contract signed. Asking without it makes any prospect a customer.
export async function ensureCustomer(q, tenantId, contactId, ownerId, userId, prospect = false) {
  const c = (await q('SELECT company_id FROM contacts WHERE id = $1', [contactId])).rows[0];
  if (!c) return null;
  const promote = async (id) => { if (!prospect) await q('UPDATE customers SET is_prospect = false WHERE id = $1 AND is_prospect', [id]); return { id, created: false }; };
  if (c.company_id) {
    const found = (await q('SELECT id FROM customers WHERE company_id = $1', [c.company_id])).rows[0];
    if (found) return promote(found.id);
    // A person who was a customer alone and now sits in a company: the account moves up to the company.
    const moved = (await q(
      `UPDATE customers SET kind = 'company', company_id = $2, contact_id = NULL WHERE contact_id = $1 RETURNING id`, [contactId, c.company_id])).rows[0];
    if (moved) return promote(moved.id);
  } else {
    const found = (await q('SELECT id FROM customers WHERE contact_id = $1', [contactId])).rows[0];
    if (found) return promote(found.id);
  }
  const { rows } = await q(
    `INSERT INTO customers (tenant_id, kind, company_id, contact_id, owner_id, created_by, is_prospect) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [tenantId, c.company_id ? 'company' : 'person', c.company_id, c.company_id ? null : contactId, ownerId || null, userId || null, prospect]);
  return { id: rows[0].id, created: true };
}
