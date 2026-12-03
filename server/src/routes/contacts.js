import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { findOrCreateCompany, normalizePhone, updateContact } from '../lib/contacts.js';
import { sanitizeCustom } from '../lib/custom.js';

const router = Router();
const uuid = z.string().uuid();
const text = (max) => z.string().trim().max(max).nullish();

// A user limited to themselves or their team sees the contacts those people created or have a deal with.
const scope = (req) => req.scopeIds;
const VISIBLE = `($1::uuid[] IS NULL OR c.created_by = ANY($1) OR EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = c.id AND l.owner_id = ANY($1)))`;

const contactSchema = z.object({
  name: z.string().trim().min(1).max(160), phone: text(40), email: text(160), company: text(160),
  position: text(120), notes: text(2000), custom: z.record(z.string(), z.any()).optional(),
});

router.get('/contacts', async (req, res) => {
  const f = z.object({ q: z.string().trim().max(80).optional(), company_id: uuid.optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT c.id, c.name, c.phone, c.email, c.position, c.company_id, co.name AS company, c.created_at,
            (SELECT count(*)::int FROM leads l WHERE l.contact_id = c.id AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))) AS deals,
            (SELECT COALESCE(sum(l.value), 0)::float FROM leads l JOIN stages s ON s.id = l.stage_id
              WHERE l.contact_id = c.id AND s.kind = 'open' AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))) AS open_value
       FROM contacts c LEFT JOIN companies co ON co.id = c.company_id
      WHERE ${VISIBLE}
        AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%' OR c.phone ILIKE '%' || $2 || '%' OR c.email ILIKE '%' || $2 || '%' OR co.name ILIKE '%' || $2 || '%')
        AND ($3::uuid IS NULL OR c.company_id = $3)
      ORDER BY c.updated_at DESC LIMIT 1000`, [scope(req), f.q || null, f.company_id || null]));
  res.json(rows);
});

router.get('/contacts/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { rows } = await req.db((q) => q(
    `SELECT c.id, c.name, c.phone, c.email, c.position, c.notes, c.custom, c.company_id, co.name AS company, c.created_at
       FROM contacts c LEFT JOIN companies co ON co.id = c.company_id WHERE c.id = $2 AND ${VISIBLE}`, [scope(req), id]));
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
});

router.post('/contacts', requirePermission('leads.create'), async (req, res) => {
  const body = contactSchema.parse(req.body);
  try {
    const row = await req.db(async (q) => {
      const companyId = await findOrCreateCompany(q, req, body.company);
      return (await q(
        `INSERT INTO contacts (tenant_id, name, phone, email, position, notes, company_id, created_by, custom)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [req.user.tenant_id, body.name, normalizePhone(body.phone), body.email || null, body.position || null,
          body.notes || null, companyId, req.user.id, JSON.stringify((await sanitizeCustom(q, 'contact', body.custom)) || {})])).rows[0];
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Another contact already has this phone');
    throw err;
  }
});

router.patch('/contacts/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = contactSchema.partial().parse(req.body);
  await req.db(async (q) => {
    const ok = await q(`SELECT 1 FROM contacts c WHERE c.id = $2 AND ${VISIBLE}`, [scope(req), id]);
    if (!ok.rowCount) throw notFound();
    await updateContact(q, req, id, body);
  });
  res.json({ id });
});

router.delete('/contacts/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  try {
    const r = await req.db((q) => q(`DELETE FROM contacts c WHERE c.id = $2 AND ${VISIBLE}`, [scope(req), id]));
    if (!r.rowCount) throw notFound();
    res.status(204).end();
  } catch (err) {
    if (err.code === '23503') throw new HttpError(409, 'Delete this contact\'s deals first');
    throw err;
  }
});

// ---- Companies (shared across the tenant; counts follow the user's lead visibility) ----
const companySchema = z.object({ name: z.string().trim().min(1).max(160), phone: text(40), website: text(200), address: text(300), notes: text(2000) });

router.get('/companies', async (req, res) => {
  const f = z.object({ q: z.string().trim().max(80).optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT co.id, co.name, co.phone, co.website, co.address, co.notes, co.created_at,
            (SELECT count(*)::int FROM contacts c WHERE c.company_id = co.id AND ${VISIBLE}) AS contacts,
            (SELECT count(*)::int FROM leads l JOIN contacts c ON c.id = l.contact_id
              WHERE c.company_id = co.id AND ($1::uuid[] IS NULL OR l.owner_id = ANY($1))) AS deals
       FROM companies co WHERE ($2::text IS NULL OR co.name ILIKE '%' || $2 || '%')
      ORDER BY co.name LIMIT 1000`, [scope(req), f.q || null]));
  res.json(rows);
});

const saveCompany = async (req, id) => {
  const body = companySchema.parse(req.body);
  const vals = [body.name, body.phone || null, body.website || null, body.address || null, body.notes || null];
  try {
    const { rows } = await req.db((q) => (id
      ? q('UPDATE companies SET name = $1, phone = $2, website = $3, address = $4, notes = $5 WHERE id = $6 RETURNING id', [...vals, id])
      : q('INSERT INTO companies (name, phone, website, address, notes, tenant_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [...vals, req.user.tenant_id, req.user.id])));
    if (!rows[0]) throw notFound();
    return rows[0];
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Company name already exists');
    throw err;
  }
};
router.post('/companies', requirePermission('leads.create'), async (req, res) => res.status(201).json(await saveCompany(req, null)));
router.patch('/companies/:id', requirePermission('leads.edit'), async (req, res) => res.json(await saveCompany(req, uuid.parse(req.params.id))));
router.delete('/companies/:id', requirePermission('leads.delete'), async (req, res) => {
  const r = await req.db((q) => q('DELETE FROM companies WHERE id = $1', [uuid.parse(req.params.id)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

export default router;
