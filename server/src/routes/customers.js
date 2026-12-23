import express, { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { ensureCustomer } from '../lib/customers.js';
import { LEAD_COLS, LEAD_FROM } from './crm.js';

const router = Router();
const uuid = z.string().uuid();
const scope = (req) => req.scopeIds;

// A person limited to their own (or their team's) records sees the customers they own or have a deal with.
export const VISIBLE = `($1::uuid[] IS NULL OR cu.owner_id = ANY($1) OR EXISTS (
  SELECT 1 FROM leads vl JOIN contacts vc ON vc.id = vl.contact_id
   WHERE vl.owner_id = ANY($1) AND (vc.id = cu.contact_id OR vc.company_id = cu.company_id)))`;
const BASE = `customers cu LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id
  LEFT JOIN users ou ON ou.id = cu.owner_id`;
const COLS = `cu.id, cu.kind, cu.company_id, cu.contact_id, cu.owner_id, ou.name AS owner_name, cu.created_at,
  COALESCE(co.name, pc.name) AS name, COALESCE(co.phone, pc.phone) AS phone, pc.email`;

router.get('/customers', async (req, res) => {
  const f = z.object({ q: z.string().trim().max(80).optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT ${COLS}, d.won_deals, d.won_value, d.open_deals, d.open_value, d.last_won_at, m.due_now, m.next_due, m.contracts
       FROM ${BASE}
       LEFT JOIN LATERAL (
         SELECT count(*) FILTER (WHERE s.kind = 'won')::int AS won_deals,
                COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won'), 0)::float AS won_value,
                count(*) FILTER (WHERE s.kind = 'open')::int AS open_deals,
                COALESCE(sum(l.value) FILTER (WHERE s.kind = 'open'), 0)::float AS open_value,
                max(l.closed_at) FILTER (WHERE s.kind = 'won') AS last_won_at
           FROM leads l JOIN stages s ON s.id = l.stage_id JOIN contacts lc ON lc.id = l.contact_id
          WHERE (lc.id = cu.contact_id OR lc.company_id = cu.company_id) AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))) d ON true
       LEFT JOIN LATERAL (
         SELECT COALESCE(sum(d.amount) FILTER (WHERE d.due_date <= CURRENT_DATE), 0)::float AS due_now, min(d.due_date) FILTER (WHERE d.due_date > CURRENT_DATE) AS next_due,
                (SELECT count(*)::int FROM contracts k WHERE k.customer_id = cu.id AND k.status = 'active' AND k.stage = 'signed') AS contracts
           FROM contract_dues d JOIN contracts k ON k.id = d.contract_id
          WHERE k.customer_id = cu.id AND k.stage = 'signed' AND d.paid_at IS NULL AND NOT d.voided) m ON true
      WHERE ${VISIBLE} AND NOT cu.is_prospect
        AND ($2::text IS NULL OR co.name ILIKE '%' || $2 || '%' OR pc.name ILIKE '%' || $2 || '%' OR pc.phone ILIKE '%' || $2 || '%' OR co.phone ILIKE '%' || $2 || '%')
      ORDER BY d.last_won_at DESC NULLS LAST, cu.created_at DESC LIMIT 1000`, [scope(req), f.q || null]));
  res.json(rows);
});

// One account: its details, its people, every deal (open, won, lost) and one history across all of them.
router.get('/customers/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const data = await req.db(async (q) => {
    const cu = (await q(
      `SELECT ${COLS}, cu.notes, co.website, co.address, cu.cr_number, cu.tax_number, cu.signatory, cu.legal_address, cu.liaison_name, cu.liaison_phone, cu.liaison_email, cu.is_prospect FROM ${BASE} WHERE cu.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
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

// The account behind a deal, before or after it is won: where its documents, legal details and contracts are kept.
// Reading tells whether one exists yet; posting opens it (as a prospect) so there is somewhere to put the first file or contract.
const leadContact = async (q, req, leadId) => {
  const lead = (await q('SELECT l.contact_id, l.owner_id FROM leads l WHERE l.id = $1 AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2))', [leadId, scope(req)])).rows[0];
  if (!lead) throw notFound();
  return lead;
};
router.get('/leads/:id/account', async (req, res) => {
  const leadId = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    const lead = await leadContact(q, req, leadId);
    const row = (await q(
      `SELECT cu.id, cu.is_prospect,
              (SELECT count(*)::int FROM contracts k WHERE k.customer_id = cu.id) AS contracts,
              (SELECT count(*)::int FROM contracts k WHERE k.customer_id = cu.id AND k.approval = 'pending') AS contracts_pending,
              (SELECT count(*)::int FROM customer_files f WHERE f.customer_id = cu.id) AS files
         FROM customers cu JOIN contacts c ON c.id = $1 WHERE cu.contact_id = c.id OR cu.company_id = c.company_id`, [lead.contact_id])).rows[0];
    return row || { id: null };
  }));
});
router.post('/leads/:id/account', requirePermission('leads.edit'), async (req, res) => {
  const leadId = uuid.parse(req.params.id);
  const made = await req.db(async (q) => {
    const lead = await leadContact(q, req, leadId);
    return ensureCustomer(q, req.user.tenant_id, lead.contact_id, lead.owner_id || req.user.id, req.user.id, true);
  });
  res.status(made.created ? 201 : 200).json({ id: made.id });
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
  const legal = ['cr_number', 'tax_number', 'signatory', 'legal_address', 'liaison_name', 'liaison_phone', 'liaison_email']; // what a contract prints about the customer
  const body = z.object({
    notes: z.string().trim().max(4000).nullish(), owner_id: uuid.nullish(),
    cr_number: z.string().trim().max(60).nullish(), tax_number: z.string().trim().max(60).nullish(),
    signatory: z.string().trim().max(160).nullish(), legal_address: z.string().trim().max(300).nullish(),
    liaison_name: z.string().trim().max(160).nullish(), liaison_phone: z.string().trim().max(40).nullish(), liaison_email: z.string().trim().max(200).nullish(),
    // The account's own details, edited here instead of through one of its deals. A company's name and website live on
    // the company itself, so every deal, quote and contract of that company shows the change. One address serves everywhere.
    name: z.string().trim().min(1).max(160).optional(), website: z.string().trim().max(200).nullish(), address: z.string().trim().max(300).nullish(),
  }).parse(req.body);
  if (body.address !== undefined) body.legal_address = null; // kept on the company (or below, for a person); the older separate copy goes
  if (body.owner_id !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  req.assertAssignable(body.owner_id);
  try {
    await req.db(async (q) => {
    const { rowCount } = await q(
      `UPDATE customers cu SET notes = CASE WHEN $3 THEN $4 ELSE cu.notes END, owner_id = CASE WHEN $5 THEN $6::uuid ELSE cu.owner_id END,
              ${legal.map((k, i) => `${k} = CASE WHEN $${7 + i * 2} THEN $${8 + i * 2} ELSE cu.${k} END`).join(', ')}
        WHERE cu.id = $2 AND ${VISIBLE}`,
      [scope(req), id, body.notes !== undefined, body.notes || null, body.owner_id !== undefined, body.owner_id || null,
        ...legal.flatMap((k) => [body[k] !== undefined, body[k] || null])]);
    if (!rowCount) throw notFound();
    const { company_id: companyId } = (await q('SELECT company_id FROM customers WHERE id = $1', [id])).rows[0];
    if (companyId) {
      await q(
        `UPDATE companies SET name = COALESCE($2, name), website = CASE WHEN $3 THEN $4 ELSE website END, address = CASE WHEN $5 THEN $6 ELSE address END WHERE id = $1`,
        [companyId, body.name ?? null, body.website !== undefined, body.website || null, body.address !== undefined, body.address || null]);
    } else if (body.address !== undefined) {
      await q('UPDATE customers SET legal_address = $2 WHERE id = $1', [id, body.address || null]); // a person has no company to hold it
    }
    });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Company name already exists');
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

// ---- Documents on the account (register, tax card, contracts) ----
const FILE_MAX = 10 * 1024 * 1024;          // one file
const FILES_PER_CUSTOMER = 60;
const TENANT_MAX = 2 * 1024 * 1024 * 1024;  // everything a company keeps, so one company cannot fill the disk
// What the browser may show in place. Anything else is only ever downloaded, never opened as a page.
const sniff = (buf) => {
  const hex = buf.subarray(0, 12).toString('hex');
  return hex.startsWith('ffd8ff') ? 'image/jpeg' : hex.startsWith('89504e47') ? 'image/png' : hex.startsWith('25504446') ? 'application/pdf'
    : (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') ? 'image/webp' : 'application/octet-stream';
};
const seen = async (q, req, id) => { if (!(await q(`SELECT 1 FROM customers cu WHERE cu.id = $2 AND ${VISIBLE}`, [scope(req), id])).rowCount) throw notFound(); };

router.get('/customers/:id/files', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    await seen(q, req, id);
    return (await q(
      `SELECT f.id, f.name, f.label, f.mime, f.size, f.created_at, u.name AS by_name FROM customer_files f LEFT JOIN users u ON u.id = f.uploaded_by
        WHERE f.customer_id = $1 ORDER BY f.created_at DESC`, [id])).rows;
  }));
});

// The file travels as the request body itself (not JSON), its name and label in the address.
router.post('/customers/:id/files', requirePermission('leads.edit'), express.raw({ type: () => true, limit: FILE_MAX }), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const f = z.object({ name: z.string().trim().min(1).max(200), label: z.string().trim().max(120).optional() }).parse(req.query);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Choose a file');
  const row = await req.db(async (q) => {
    await seen(q, req, id);
    const use = (await q('SELECT count(*) FILTER (WHERE customer_id = $1)::int AS here, COALESCE(sum(size), 0)::bigint AS total FROM customer_files', [id])).rows[0];
    if (use.here >= FILES_PER_CUSTOMER) throw new HttpError(400, 'This customer already has the most files allowed');
    if (Number(use.total) + req.body.length > TENANT_MAX) throw new HttpError(400, 'Your file storage is full');
    return (await q(
      `INSERT INTO customer_files (tenant_id, customer_id, name, label, mime, size, data, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, name, label, mime, size, created_at`,
      [req.user.tenant_id, id, f.name.replace(/[\\/\x00-\x1f]/g, '_'), f.label || null, sniff(req.body), req.body.length, req.body, req.user.id])).rows[0];
  });
  res.status(201).json(row);
});

router.get('/customers/:id/files/:fileId', async (req, res) => {
  const id = uuid.parse(req.params.id); const fileId = uuid.parse(req.params.fileId);
  const row = await req.db(async (q) => {
    await seen(q, req, id);
    return (await q('SELECT name, mime, data FROM customer_files WHERE id = $1 AND customer_id = $2', [fileId, id])).rows[0];
  });
  if (!row) throw notFound();
  const inline = row.mime !== 'application/octet-stream';
  res.set({
    'Content-Type': row.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
  }).send(row.data);
});

router.delete('/customers/:id/files/:fileId', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id); const fileId = uuid.parse(req.params.fileId);
  const n = await req.db(async (q) => {
    await seen(q, req, id);
    return (await q('DELETE FROM customer_files WHERE id = $1 AND customer_id = $2', [fileId, id])).rowCount;
  });
  if (!n) throw notFound();
  res.status(204).end();
});

export default router;
