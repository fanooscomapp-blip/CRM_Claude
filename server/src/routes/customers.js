import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { ensureCustomer } from '../lib/customers.js';
import { LEAD_COLS, LEAD_FROM } from './crm.js';

const router = Router();
const uuid = z.string().uuid();
const scope = (req) => req.scopeIds;

// A person limited to their own (or their team's) records sees the customers they own or have a deal with.
const VISIBLE = `($1::uuid[] IS NULL OR cu.owner_id = ANY($1) OR EXISTS (
  SELECT 1 FROM leads vl JOIN contacts vc ON vc.id = vl.contact_id
   WHERE vl.owner_id = ANY($1) AND (vc.id = cu.contact_id OR vc.company_id = cu.company_id)))`;
const BASE = `customers cu LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id
  LEFT JOIN users ou ON ou.id = cu.owner_id`;
const COLS = `cu.id, cu.kind, cu.company_id, cu.contact_id, cu.owner_id, ou.name AS owner_name, cu.created_at,
  COALESCE(co.name, pc.name) AS name, COALESCE(co.phone, pc.phone) AS phone, pc.email`;

router.get('/customers', async (req, res) => {
  const f = z.object({ q: z.string().trim().max(80).optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT ${COLS}, d.won_deals, d.won_value, d.open_deals, d.open_value, d.last_won_at
       FROM ${BASE}
       LEFT JOIN LATERAL (
         SELECT count(*) FILTER (WHERE s.kind = 'won')::int AS won_deals,
                COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won'), 0)::float AS won_value,
                count(*) FILTER (WHERE s.kind = 'open')::int AS open_deals,
                COALESCE(sum(l.value) FILTER (WHERE s.kind = 'open'), 0)::float AS open_value,
                max(l.closed_at) FILTER (WHERE s.kind = 'won') AS last_won_at
           FROM leads l JOIN stages s ON s.id = l.stage_id JOIN contacts lc ON lc.id = l.contact_id
          WHERE (lc.id = cu.contact_id OR lc.company_id = cu.company_id) AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))) d ON true
      WHERE ${VISIBLE}
        AND ($2::text IS NULL OR co.name ILIKE '%' || $2 || '%' OR pc.name ILIKE '%' || $2 || '%' OR pc.phone ILIKE '%' || $2 || '%' OR co.phone ILIKE '%' || $2 || '%')
      ORDER BY d.last_won_at DESC NULLS LAST, cu.created_at DESC LIMIT 1000`, [scope(req), f.q || null]));
  res.json(rows);
});

// One account: its details, its people, every deal (open, won, lost) and one history across all of them.
router.get('/customers/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const data = await req.db(async (q) => {
    const cu = (await q(
      `SELECT ${COLS}, cu.notes, co.website, co.address FROM ${BASE} WHERE cu.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
    if (!cu) throw notFound();
    const mine = `(c.id = $2 OR c.company_id = $3)`;
    const args = [scope(req), cu.contact_id, cu.company_id];
    const contacts = (await q(
      'SELECT c.id, c.name, c.phone, c.email, c.position FROM contacts c WHERE c.id = $1 OR c.company_id = $2 ORDER BY c.created_at LIMIT 200',
      [cu.contact_id, cu.company_id])).rows;
    const deals = (await q(
      `SELECT ${LEAD_COLS} FROM ${LEAD_FROM} WHERE ${mine} AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))
        ORDER BY l.created_at DESC LIMIT 500`, args)).rows;
    const history = (await q(
      `SELECT a.id, a.type, a.body, a.created_at, u.name AS user_name, l.id AS lead_id, l.name AS lead_title
         FROM activities a JOIN leads l ON l.id = a.lead_id JOIN contacts c ON c.id = l.contact_id LEFT JOIN users u ON u.id = a.user_id
        WHERE ${mine} AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1)) ORDER BY a.created_at DESC LIMIT 200`, args)).rows;
    return { ...cu, contacts, deals, history };
  });
  res.json(data);
});

// Make an existing contact (or their company) a customer by hand, for accounts won before the CRM.
router.post('/customers', requirePermission('leads.edit'), async (req, res) => {
  const { contact_id } = z.object({ contact_id: uuid }).parse(req.body);
  const made = await req.db((q) => ensureCustomer(q, req.user.tenant_id, contact_id, req.user.id, req.user.id));
  if (!made) throw new HttpError(400, 'Unknown contact');
  res.status(made.created ? 201 : 200).json(made);
});

router.patch('/customers/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({ notes: z.string().trim().max(4000).nullish(), owner_id: uuid.nullish() }).parse(req.body);
  if (body.owner_id !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  req.assertAssignable(body.owner_id);
  try {
    const { rowCount } = await req.db((q) => q(
      `UPDATE customers cu SET notes = CASE WHEN $3 THEN $4 ELSE cu.notes END, owner_id = CASE WHEN $5 THEN $6::uuid ELSE cu.owner_id END
        WHERE cu.id = $2 AND ${VISIBLE}`,
      [scope(req), id, body.notes !== undefined, body.notes || null, body.owner_id !== undefined, body.owner_id || null]));
    if (!rowCount) throw notFound();
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
  res.json({ id });
});

// Removes the account only; the contact, the company and their deals stay.
router.delete('/customers/:id', requirePermission('leads.delete'), async (req, res) => {
  const r = await req.db((q) => q(`DELETE FROM customers cu WHERE cu.id = $2 AND ${VISIBLE}`, [scope(req), uuid.parse(req.params.id)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

export default router;
