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

router.put('/stages/order', requirePermission('pipeline.manage'), async (req, res) => {
  const { ids } = z.object({ ids: z.array(uuid).min(1).max(100) }).parse(req.body);
  await req.db(async (q) => {
    for (const [i, id] of ids.entries()) await q('UPDATE stages SET position = $2 WHERE id = $1', [id, i]);
  });
  res.json({ ok: true });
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
  source: z.string().trim().min(1).max(40).optional(),
  value: z.coerce.number().min(0).max(1e11).optional(),
  expected_close: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  lost_reason: z.string().trim().max(300).nullish(),
  stage_id: uuid.optional(),
  owner_id: uuid.nullish(),
});

const LEAD_COLS = `l.id, l.name, l.phone, l.email, l.company, l.source, l.value, l.stage_id, l.owner_id,
  to_char(l.expected_close, 'YYYY-MM-DD') AS expected_close, l.lost_reason,
  l.created_at, l.updated_at, u.name AS owner_name, s.name AS stage_name, s.kind AS stage_kind,
  (SELECT min(t.due_at) FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL) AS next_task_at`;

const leadFilters = z.object({
  q: z.string().trim().max(80).optional(),
  stage_id: uuid.optional(),
  owner_id: z.union([uuid, z.literal('none')]).optional(),
  source: z.string().trim().max(40).optional(),
});

const listLeads = (req, limit) => {
  const f = leadFilters.parse(req.query);
  // A restricted user is always pinned to their own leads, whatever owner filter they send.
  const owner = scope(req) || (f.owner_id && f.owner_id !== 'none' ? f.owner_id : null);
  return req.db((q) => q(
    `SELECT ${LEAD_COLS} FROM leads l JOIN stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
      WHERE ($1::uuid IS NULL OR l.owner_id = $1)
        AND ($2::boolean IS NOT TRUE OR l.owner_id IS NULL)
        AND ($3::text IS NULL OR l.name ILIKE '%' || $3 || '%' OR l.phone ILIKE '%' || $3 || '%' OR l.company ILIKE '%' || $3 || '%' OR l.email ILIKE '%' || $3 || '%')
        AND ($4::uuid IS NULL OR l.stage_id = $4)
        AND ($5::text IS NULL OR l.source = $5)
      ORDER BY l.updated_at DESC LIMIT ${Number(limit)}`,
    [owner, !scope(req) && f.owner_id === 'none', f.q || null, f.stage_id || null, f.source || null]));
};

router.get('/leads', async (req, res) => res.json((await listLeads(req, 1000)).rows));

// CSV for Excel (UTF-8 with BOM). Cells that could be read as formulas are neutralised.
const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
router.get('/leads/export.csv', async (req, res) => {
  const { rows } = await listLeads(req, 20000);
  const cols = ['name', 'phone', 'email', 'company', 'source', 'value', 'stage_name', 'owner_name', 'expected_close', 'lost_reason', 'created_at'];
  const lines = [cols.join(',')];
  for (const r of rows) {
    lines.push(cols.map((c) => csvCell(c === 'created_at' ? r[c].toISOString().slice(0, 10) : r[c])).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="leads.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));
});

const logActivity = (q, req, leadId, type, body) => q(
  'INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5)',
  [req.user.tenant_id, leadId, req.user.id, type, body]);

router.post('/leads', requirePermission('leads.create'), async (req, res) => {
  const body = leadFields.parse(req.body);
  // Only people who may assign can hand a new lead to someone else.
  const owner = req.can('leads.assign') && body.owner_id !== undefined ? body.owner_id : req.user.id;
  try {
    const row = await req.db(async (q) => {
      await assertLeadSlot(q);
      const { rows } = await q(
        `INSERT INTO leads (tenant_id, name, phone, email, company, source, value, expected_close, owner_id, stage_id)
         VALUES ($1,$2,$3,$4,$5,COALESCE($6,'manual'),COALESCE($7,0),$8,$9,
           COALESCE($10, (SELECT s.id FROM stages s JOIN pipelines p ON p.id = s.pipeline_id WHERE p.is_default ORDER BY s.position LIMIT 1)))
         RETURNING id`,
        [req.user.tenant_id, body.name, body.phone ?? null, body.email ?? null, body.company ?? null,
          body.source ?? null, body.value ?? null, body.expected_close ?? null, owner, body.stage_id ?? null]);
      await logActivity(q, req, rows[0].id, 'created', '');
      return rows[0];
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

router.patch('/leads/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = leadFields.partial().parse(req.body);
  if (body.owner_id !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  const sets = []; const params = [id];
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    params.push(v); sets.push(`${k} = $${params.length}`);
  }
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  try {
    await req.db(async (q) => {
      const cur = (await q(
        `SELECT l.stage_id, l.owner_id, s.name AS stage_name, u.name AS owner_name
           FROM leads l JOIN stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
          WHERE l.id = $1 AND ($2::uuid IS NULL OR l.owner_id = $2) FOR UPDATE OF l`, [id, scope(req)])).rows[0];
      if (!cur) throw notFound();
      const stageChanged = body.stage_id !== undefined && body.stage_id !== cur.stage_id;
      const ownerChanged = body.owner_id !== undefined && (body.owner_id ?? null) !== cur.owner_id;
      if (stageChanged) sets.push('stage_changed_at = now()');
      await q(`UPDATE leads SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
      // Automatic history: who moved the lead between stages / reassigned it, and when.
      if (stageChanged) {
        const to = (await q('SELECT name FROM stages WHERE id = $1', [body.stage_id])).rows[0];
        await logActivity(q, req, id, 'stage_change', `${cur.stage_name} → ${to.name}`);
      }
      if (ownerChanged) {
        const to = body.owner_id ? (await q('SELECT name FROM users WHERE id = $1', [body.owner_id])).rows[0] : null;
        await logActivity(q, req, id, 'owner_change', `${cur.owner_name || '—'} → ${to?.name || '—'}`);
      }
    });
    res.json({ id });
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
  const body = z.object({ type: z.enum(['note', 'call', 'meeting', 'email', 'whatsapp']).default('note'), body: z.string().trim().min(1).max(4000) }).parse(req.body);
  const row = await req.db(async (q) => {
    await visibleLead(q, req, id);
    return (await q(
      'INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [req.user.tenant_id, id, req.user.id, body.type, body.body])).rows[0];
  });
  res.status(201).json(row);
});

// ---- Tasks & calendar ----
const taskFields = z.object({
  title: z.string().trim().min(1).max(200),
  type: z.enum(['task', 'call', 'meeting', 'follow_up']).default('task'),
  due_at: z.string().datetime({ offset: true }),
  duration_min: z.number().int().positive().max(1440).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  lead_id: uuid.nullish(),
  assigned_to: uuid.optional(),
});

const TASK_COLS = `t.id, t.type, t.title, t.notes, t.due_at, t.duration_min, t.done_at, t.lead_id, t.assigned_to,
  l.name AS lead_name, u.name AS assignee_name`;

router.get('/tasks', async (req, res) => {
  const f = z.object({
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    status: z.enum(['open', 'done', 'all']).default('all'),
    lead_id: uuid.optional(),
    assigned_to: uuid.optional(),
  }).parse(req.query);
  const assignee = scope(req) || f.assigned_to || null;
  const { rows } = await req.db((q) => q(
    `SELECT ${TASK_COLS} FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id JOIN users u ON u.id = t.assigned_to
      WHERE ($1::uuid IS NULL OR t.assigned_to = $1)
        AND ($2::timestamptz IS NULL OR t.due_at >= $2) AND ($3::timestamptz IS NULL OR t.due_at < $3)
        AND ($4::text = 'all' OR ($4 = 'open' AND t.done_at IS NULL) OR ($4 = 'done' AND t.done_at IS NOT NULL))
        AND ($5::uuid IS NULL OR t.lead_id = $5)
      ORDER BY t.due_at LIMIT 2000`, [assignee, f.from || null, f.to || null, f.status, f.lead_id || null]));
  res.json(rows);
});

router.post('/tasks', async (req, res) => {
  const body = taskFields.parse(req.body);
  const assignee = req.can('leads.assign') && body.assigned_to ? body.assigned_to : req.user.id;
  try {
    const row = await req.db(async (q) => {
      if (body.lead_id) await visibleLead(q, req, body.lead_id);
      return (await q(
        `INSERT INTO tasks (tenant_id, lead_id, assigned_to, created_by, type, title, notes, due_at, duration_min)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [req.user.tenant_id, body.lead_id ?? null, assignee, req.user.id, body.type, body.title, body.notes ?? null,
          body.due_at, body.duration_min ?? null])).rows[0];
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown user or lead');
    throw err;
  }
});

router.patch('/tasks/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = taskFields.partial().extend({ done: z.boolean().optional() }).parse(req.body);
  if (body.assigned_to !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  const sets = []; const params = [id, scope(req)];
  const add = (sql, v) => { params.push(v); sets.push(sql.replace('?', `$${params.length}`)); };
  for (const k of ['title', 'type', 'due_at', 'duration_min', 'notes', 'lead_id', 'assigned_to']) {
    if (body[k] !== undefined) add(`${k} = ?`, body[k]);
  }
  if (body.done !== undefined) sets.push(body.done ? 'done_at = COALESCE(done_at, now())' : 'done_at = NULL');
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  try {
    const row = await req.db(async (q) => {
      if (body.lead_id) await visibleLead(q, req, body.lead_id);
      return (await q(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $1 AND ($2::uuid IS NULL OR assigned_to = $2) RETURNING id`, params)).rows[0];
    });
    if (!row) throw notFound();
    res.json(row);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown user or lead');
    throw err;
  }
});

router.delete('/tasks/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const r = await req.db((q) => q('DELETE FROM tasks WHERE id = $1 AND ($2::uuid IS NULL OR assigned_to = $2)', [id, scope(req)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Dashboard ----
router.get('/dashboard', async (req, res) => {
  const me = scope(req);
  const data = await req.db(async (q) => {
    const byStage = (await q(
      `SELECT s.id, s.name, s.kind, count(l.id)::int AS count, COALESCE(sum(l.value), 0)::float AS value
         FROM stages s JOIN pipelines p ON p.id = s.pipeline_id AND p.is_default
         LEFT JOIN leads l ON l.stage_id = s.id AND ($1::uuid IS NULL OR l.owner_id = $1)
        GROUP BY s.id ORDER BY s.position`, [me])).rows;
    const byOwner = (await q(
      `SELECT COALESCE(u.name, '') AS name, count(*)::int AS count,
              count(*) FILTER (WHERE s.kind = 'won')::int AS won,
              COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won'), 0)::float AS won_value
         FROM leads l JOIN stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
        WHERE ($1::uuid IS NULL OR l.owner_id = $1) GROUP BY u.name ORDER BY count DESC LIMIT 20`, [me])).rows;
    const bySource = (await q(
      `SELECT l.source AS name, count(*)::int AS count FROM leads l
        WHERE ($1::uuid IS NULL OR l.owner_id = $1) GROUP BY l.source ORDER BY count DESC LIMIT 10`, [me])).rows;
    const month = (await q(
      `SELECT count(*) FILTER (WHERE l.created_at >= date_trunc('month', now()))::int AS new_leads,
              count(*) FILTER (WHERE s.kind = 'won' AND l.stage_changed_at >= date_trunc('month', now()))::int AS won,
              COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won' AND l.stage_changed_at >= date_trunc('month', now())), 0)::float AS won_value,
              count(*) FILTER (WHERE s.kind = 'lost' AND l.stage_changed_at >= date_trunc('month', now()))::int AS lost
         FROM leads l JOIN stages s ON s.id = l.stage_id WHERE ($1::uuid IS NULL OR l.owner_id = $1)`, [me])).rows[0];
    // "My" tasks for everyone: the dashboard is personal on this point.
    const tasks = (await q(
      `SELECT count(*) FILTER (WHERE due_at < now())::int AS overdue,
              count(*) FILTER (WHERE due_at >= now() AND due_at < now() + interval '24 hours')::int AS next_24h
         FROM tasks WHERE done_at IS NULL AND assigned_to = $1`, [req.user.id])).rows[0];
    return { byStage, byOwner, bySource, month, tasks };
  });
  res.json(data);
});

export default router;