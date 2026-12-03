import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { assertLeadSlot } from '../lib/limits.js';

const router = Router();
const uuid = z.string().uuid();

// ---- Pipeline ----
router.get('/pipeline', async (req, res) => {
  const data = await req.db(async (q) => {
    const pipeline = (await q('SELECT id, name FROM pipelines WHERE is_default ORDER BY created_at LIMIT 1')).rows[0];
    const stages = (await q('SELECT id, name, position, kind FROM stages WHERE pipeline_id = $1 ORDER BY position', [pipeline.id])).rows;
    return { ...pipeline, stages };
  });
  res.json(data);
});

router.post('/stages', requirePermission('pipeline.manage'), async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(['open', 'won', 'lost']).default('open') }).parse(req.body);
  const { rows } = await req.db((q) => q(
    `INSERT INTO stages (tenant_id, pipeline_id, name, kind, position)
     SELECT $1, p.id, $2, $3, COALESCE((SELECT max(position) + 1 FROM stages s WHERE s.pipeline_id = p.id), 0)
       FROM pipelines p WHERE p.is_default LIMIT 1
     RETURNING id, name, position, kind`, [req.user.tenant_id, body.name, body.kind]));
  res.status(201).json(rows[0]);
});

router.patch('/stages/:id', requirePermission('pipeline.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    kind: z.enum(['open', 'won', 'lost']).optional(),
    position: z.number().int().min(0).optional(),
  }).parse(req.body);
  const { rows } = await req.db((q) => q(
    `UPDATE stages SET name = COALESCE($2, name), kind = COALESCE($3, kind), position = COALESCE($4, position)
      WHERE id = $1 RETURNING id, name, position, kind`, [id, body.name ?? null, body.kind ?? null, body.position ?? null]));
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
});

router.delete('/stages/:id', requirePermission('pipeline.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  try {
    const r = await req.db((q) => q('DELETE FROM stages WHERE id = $1', [id]));
    if (!r.rowCount) throw notFound();
    res.status(204).end();
  } catch (err) {
    if (err.code === '23503') throw new HttpError(409, 'Move the leads out of this stage first');
    throw err;
  }
});

// ---- Leads ----
// Users without leads.view_all only ever see and touch leads assigned to them.
const scope = (req) => (req.can('leads.view_all') ? null : req.user.id);

const leadFields = z.object({
  name: z.string().trim().min(1).max(160),
  phone: z.string().trim().max(40).nullish(),
  email: z.string().trim().max(160).nullish(),
  company: z.string().trim().max(160).nullish(),
  source: z.string().trim().max(40).optional(),
  value: z.coerce.number().min(0).max(1e11).optional(),
  stage_id: uuid.optional(),
  owner_id: uuid.nullish(),
});

const LEAD_COLS = `l.id, l.name, l.phone, l.email, l.company, l.source, l.value, l.stage_id, l.owner_id,
  l.created_at, l.updated_at, u.name AS owner_name`;

router.get('/leads', async (req, res) => {
  const search = z.string().trim().max(80).optional().parse(req.query.q);
  const { rows } = await req.db((q) => q(
    `SELECT ${LEAD_COLS} FROM leads l LEFT JOIN users u ON u.id = l.owner_id
      WHERE ($1::uuid IS NULL OR l.owner_id = $1)
        AND ($2::text IS NULL OR l.name ILIKE '%' || $2 || '%' OR l.phone ILIKE '%' || $2 || '%' OR l.company ILIKE '%' || $2 || '%')
      ORDER BY l.updated_at DESC LIMIT 500`, [scope(req), search || null]));
  res.json(rows);
});

router.post('/leads', requirePermission('leads.create'), async (req, res) => {
  const body = leadFields.parse(req.body);
  // Only people who may assign can hand a new lead to someone else.
  const owner = req.can('leads.assign') && body.owner_id !== undefined ? body.owner_id : req.user.id;
  try {
    const { rows } = await req.db(async (q) => {
      await assertLeadSlot(q);
      return q(
      `INSERT INTO leads (tenant_id, name, phone, email, company, source, value, owner_id, stage_id)
       VALUES ($1,$2,$3,$4,$5,COALESCE($6,'manual'),COALESCE($7,0),$8,
         COALESCE($9, (SELECT s.id FROM stages s JOIN pipelines p ON p.id = s.pipeline_id WHERE p.is_default ORDER BY s.position LIMIT 1)))
       RETURNING id`,
      [req.user.tenant_id, body.name, body.phone ?? null, body.email ?? null, body.company ?? null,
        body.source ?? null, body.value ?? null, owner, body.stage_id ?? null]);
    });
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

router.patch('/leads/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = leadFields.partial().parse(req.body);
  if (body.owner_id !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  const sets = []; const params = [id, scope(req)];
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    params.push(v); sets.push(`${k} = $${params.length}`);
  }
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  try {
    const { rows } = await req.db((q) => q(
      `UPDATE leads SET ${sets.join(', ')}, updated_at = now()
        WHERE id = $1 AND ($2::uuid IS NULL OR owner_id = $2) RETURNING id`, params));
    if (!rows[0]) throw notFound();
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

router.delete('/leads/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const r = await req.db((q) => q('DELETE FROM leads WHERE id = $1 AND ($2::uuid IS NULL OR owner_id = $2)', [id, scope(req)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Activity timeline ----
const visibleLead = async (q, req, id) => {
  const r = await q('SELECT 1 FROM leads WHERE id = $1 AND ($2::uuid IS NULL OR owner_id = $2)', [id, scope(req)]);
  if (!r.rowCount) throw notFound();
};

router.get('/leads/:id/activities', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const rows = await req.db(async (q) => {
    await visibleLead(q, req, id);
    return (await q(
      `SELECT a.id, a.type, a.body, a.created_at, u.name AS user_name
         FROM activities a LEFT JOIN users u ON u.id = a.user_id WHERE a.lead_id = $1 ORDER BY a.created_at DESC`, [id])).rows;
  });
  res.json(rows);
});

router.post('/leads/:id/activities', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({ type: z.enum(['note', 'call', 'meeting']).default('note'), body: z.string().trim().min(1).max(4000) }).parse(req.body);
  const row = await req.db(async (q) => {
    await visibleLead(q, req, id);
    return (await q(
      'INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [req.user.tenant_id, id, req.user.id, body.type, body.body])).rows[0];
  });
  res.status(201).json(row);
});

export default router;
