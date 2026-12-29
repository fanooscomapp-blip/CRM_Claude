import { Router } from 'express';
import { z } from 'zod';
import { decidesFor } from '../lib/approvals.js';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { assertLeadSlot, tenantPlan } from '../lib/limits.js';
import { findOrCreateContact, updateContact, normalizePhone, notify } from '../lib/contacts.js';
import { sanitizeCustom } from '../lib/custom.js';
import { pickOwner } from '../lib/distribution.js';
import { CONV_VISIBLE } from '../lib/whatsapp.js';
import { ensureCustomer, LOST_REASONS } from '../lib/customers.js';
import { moments, todayAt, isDay, addDays, tzOffset } from '../lib/period.js';

const router = Router();
const uuid = z.string().uuid();

// ---- Pipeline ----
// One pipeline with its stages: ?id=... or the default one.
router.get('/pipeline', async (req, res) => {
  const id = uuid.optional().parse(req.query.id);
  const data = await req.db(async (q) => {
    const pipeline = (await q('SELECT id, name FROM pipelines WHERE ($1::uuid IS NULL AND is_default) OR id = $1 ORDER BY created_at LIMIT 1', [id || null])).rows[0];
    if (!pipeline) throw notFound();
    const stages = (await q('SELECT id, name, position, kind FROM stages WHERE pipeline_id = $1 ORDER BY position', [pipeline.id])).rows;
    return { ...pipeline, stages };
  });
  res.json(data);
});

router.post('/stages', requirePermission('pipeline.manage'), async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(60), kind: z.enum(['open', 'won', 'lost']).default('open'), pipeline_id: uuid.optional() }).parse(req.body);
  const { rows } = await req.db((q) => q(
    `INSERT INTO stages (tenant_id, pipeline_id, name, kind, position)
     SELECT $1, p.id, $2, $3, COALESCE((SELECT max(position) + 1 FROM stages s WHERE s.pipeline_id = p.id), 0)
       FROM pipelines p WHERE ($4::uuid IS NULL AND p.is_default) OR p.id = $4 LIMIT 1
     RETURNING id, name, position, kind`, [req.user.tenant_id, body.name, body.kind, body.pipeline_id || null]));
  if (!rows[0]) throw notFound();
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

// ---- Leads (deals) ----
// A lead is a deal in the pipeline; the person lives in contacts (see routes/contacts.js).
// Whose records the user may see and touch: null = the whole company, otherwise a list of user ids
// (just themselves, or themselves plus their team). Set in middleware/auth.js from the role's scope.
const scope = (req) => req.scopeIds;

const text = (max) => z.string().trim().max(max).nullish();
const contactFields = { name: z.string().trim().min(1).max(160), phone: text(40), email: text(160), company: text(160) };
const dealFields = {
  title: text(160),
  source: z.string().trim().min(1).max(40).optional(),
  value: z.coerce.number().min(0).max(1e11).optional(),
  expected_close: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  lost_reason: text(300),
  lost_reason_code: z.enum(LOST_REASONS).nullish(),
  stage_id: uuid.optional(),
  pipeline_id: uuid.optional(),
  owner_id: uuid.nullish(),
  custom: z.record(z.string(), z.any()).optional(),
};

// `name` / `phone` / `email` / `company` come from the linked contact; `title` is the deal's own name.
export const LEAD_COLS = `l.id, l.name AS title, l.contact_id, c.name, c.phone, c.email, c.company_id, co.name AS company,
  l.source, l.source_detail, l.source_url, l.value, l.stage_id, s.pipeline_id, l.owner_id, l.custom, c.custom AS contact_custom,
  to_char(l.expected_close, 'YYYY-MM-DD') AS expected_close, l.lost_reason, l.lost_reason_code, l.closed_at,
  l.created_at, l.updated_at, l.stage_changed_at, u.name AS owner_name, s.name AS stage_name, s.kind AS stage_kind,
  (SELECT min(t.due_at) FROM tasks t WHERE t.lead_id = l.id AND t.done_at IS NULL) AS next_task_at,
  (SELECT count(*)::int FROM leads l2 WHERE l2.contact_id = l.contact_id) AS contact_deals`;
export const LEAD_FROM = `leads l JOIN stages s ON s.id = l.stage_id JOIN contacts c ON c.id = l.contact_id
  LEFT JOIN companies co ON co.id = c.company_id LEFT JOIN users u ON u.id = l.owner_id`;

const leadFilters = z.object({
  q: z.string().trim().max(80).optional(),
  stage_id: uuid.optional(),
  owner_id: z.union([uuid, z.literal('none')]).optional(),
  source: z.string().trim().max(40).optional(),
  contact_id: uuid.optional(),
  pipeline_id: uuid.optional(),
  status: z.enum(['open', 'won', 'lost']).optional(),
  lost_reason_code: z.enum(LOST_REASONS).optional(),
  // Periods, as calendar days in the person's own time: when the deal was added, and when it last changed stage
  // (for a won or lost deal, the day it was closed).
  created_from: z.string().optional(), created_to: z.string().optional(),
  closed_from: z.string().optional(), closed_to: z.string().optional(), tz: z.string().optional(),
});

const listLeads = (req, limit) => {
  const f = leadFilters.parse(req.query);
  // A restricted user is always pinned to their own leads, whatever owner filter they send.
  const owner = f.owner_id && f.owner_id !== 'none' ? f.owner_id : null; // a filter inside what the user may see
  const [c1, c2] = moments(f.created_from, f.created_to, f.tz);
  const [x1, x2] = moments(f.closed_from, f.closed_to, f.tz);
  return req.db((q) => q(
    `SELECT ${LEAD_COLS} FROM ${LEAD_FROM}
      WHERE ($1::uuid[] IS NULL OR l.owner_id = ANY($1))
        AND ($2::boolean IS NOT TRUE OR l.owner_id IS NULL)
        AND ($3::text IS NULL OR c.name ILIKE '%' || $3 || '%' OR c.phone ILIKE '%' || $3 || '%' OR co.name ILIKE '%' || $3 || '%'
             OR c.email ILIKE '%' || $3 || '%' OR l.name ILIKE '%' || $3 || '%')
        AND ($4::uuid IS NULL OR l.stage_id = $4)
        AND ($5::text IS NULL OR l.source = $5)
        AND ($6::uuid IS NULL OR l.contact_id = $6)
        AND ($7::uuid IS NULL OR s.pipeline_id = $7)
        AND ($8::uuid IS NULL OR l.owner_id = $8)
        AND ($9::text IS NULL OR s.kind = $9)
        AND ($10::text IS NULL OR COALESCE(l.lost_reason_code, 'other') = $10) -- a loss with no reason counts as "other", as on the dashboard
        AND ($11::timestamptz IS NULL OR l.created_at >= $11) AND ($12::timestamptz IS NULL OR l.created_at < $12)
        AND ($13::timestamptz IS NULL OR l.stage_changed_at >= $13) AND ($14::timestamptz IS NULL OR l.stage_changed_at < $14)
      ORDER BY l.updated_at DESC LIMIT ${Number(limit)}`,
    [scope(req), !scope(req) && f.owner_id === 'none', f.q || null, f.stage_id || null, f.source || null, f.contact_id || null, f.pipeline_id || null, owner, f.status || null, f.lost_reason_code || null, c1, c2, x1, x2]));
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
  const cols = ['name', 'phone', 'email', 'company', 'title', 'source', 'value', 'stage_name', 'owner_name', 'expected_close', 'lost_reason_code', 'lost_reason', 'created_at'];
  const lines = [cols.join(',')];
  for (const r of rows) {
    lines.push(cols.map((c) => csvCell(c === 'created_at' ? r[c].toISOString().slice(0, 10) : r[c])).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="leads.csv"');
  res.send('﻿' + lines.join('\r\n'));
});

const logActivity = (q, req, leadId, type, body) => q(
  'INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5)',
  [req.user.tenant_id, leadId, req.user.id, type, body]);

// First stage of the given pipeline, or of the default pipeline when none is given.
const firstStageSql = (n) => `(SELECT s.id FROM stages s JOIN pipelines p ON p.id = s.pipeline_id
  WHERE ($${n}::uuid IS NULL AND p.is_default) OR p.id = $${n} ORDER BY s.position LIMIT 1)`;

// Insert one deal for a contact (shared by single create and import).
export const insertLead = async (q, req, contactId, contactName, d, owner) => {
  const custom = (await sanitizeCustom(q, 'lead', d.custom)) || {};
  const { rows } = await q(
    `INSERT INTO leads (tenant_id, contact_id, name, source, value, expected_close, owner_id, custom, stage_id)
     VALUES ($1,$2,$3,COALESCE($4,'manual'),COALESCE($5,0),$6,$7,$8,COALESCE($9, ${firstStageSql(10)})) RETURNING id`,
    [req.user.tenant_id, contactId, (d.title || '').trim() || contactName, d.source ?? null, d.value ?? null,
      d.expected_close ?? null, owner, JSON.stringify(custom), d.stage_id ?? null, d.pipeline_id ?? null]);
  if (!rows[0]) throw new HttpError(400, 'Unknown stage or owner');
  await logActivity(q, req, rows[0].id, 'created', '');
  // A deal entered straight into a closing stage is closed from the start; a won one makes its contact a customer.
  const kind = (await q('SELECT s.kind FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.id = $1', [rows[0].id])).rows[0].kind;
  if (kind !== 'open') await q(`UPDATE leads SET closed_at = now(), lost_reason_code = CASE WHEN $2 = 'lost' THEN COALESCE($3, 'other') END WHERE id = $1`, [rows[0].id, kind, d.lost_reason_code ?? null]);
  if (kind === 'won') await ensureCustomer(q, req.user.tenant_id, contactId, owner, req.user.id);
  if (owner && owner !== req.user.id) await notify(q, req.user.tenant_id, owner, 'lead_assigned', contactName, { leadId: rows[0].id });
  return rows[0].id;
};

// Create a deal either for an existing contact (contact_id) or from contact details; a known phone
// number reuses that contact instead of creating a duplicate person.
router.post('/leads', requirePermission('leads.create'), async (req, res) => {
  const body = z.object({ ...contactFields, name: contactFields.name.optional(), contact_id: uuid.optional(), ...dealFields }).parse(req.body);
  if (!body.contact_id && !body.name) throw new HttpError(400, 'Invalid input');
  // Only people who may assign can hand a new lead to someone else.
  const owner = req.can('leads.assign') && body.owner_id !== undefined ? body.owner_id : req.user.id;
  req.assertAssignable(owner);
  try {
    const row = await req.db(async (q) => {
      await assertLeadSlot(q);
      let contact;
      if (body.contact_id) {
        const c = (await q('SELECT id, name FROM contacts WHERE id = $1', [body.contact_id])).rows[0];
        if (!c) throw new HttpError(400, 'Unknown contact');
        contact = { id: c.id, name: c.name, reused: true };
      } else {
        const r = await findOrCreateContact(q, req, body);
        const name = r.reused ? (await q('SELECT name FROM contacts WHERE id = $1', [r.id])).rows[0].name : body.name;
        contact = { ...r, name };
      }
      const id = await insertLead(q, req, contact.id, contact.name, body, owner);
      return { id, contact_id: contact.id, contact_reused: contact.reused };
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23503' || err.code === '23502') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

// Bulk import (the client parses the file and sends rows). Rows whose phone already has an open deal are skipped.
router.post('/leads/import', requirePermission('leads.create'), async (req, res) => {
  const body = z.object({
    rows: z.array(z.object({
      name: z.string().max(160).nullish(), phone: z.string().max(60).nullish(), email: z.string().max(160).nullish(),
      company: z.string().max(160).nullish(), title: z.string().max(160).nullish(), source: z.string().max(40).nullish(),
      value: z.union([z.string().max(40), z.number()]).nullish(),
    })).min(1).max(2000),
    stage_id: uuid.optional(),
    owner_id: z.union([uuid, z.literal('auto')]).nullish(), // 'auto' = hand each row out by the distribution settings
  }).parse(req.body);
  const auto = body.owner_id === 'auto' && req.can('leads.assign');
  const owner = auto ? null : (req.can('leads.assign') && body.owner_id !== undefined && body.owner_id !== 'auto' ? body.owner_id : req.user.id);
  req.assertAssignable(owner);
  try {
    const result = await req.db(async (q) => {
      const plan = await tenantPlan(q);
      let room = Infinity;
      if (plan.max_leads != null) room = plan.max_leads - (await q('SELECT count(*)::int AS n FROM leads')).rows[0].n;
      const out = { created: 0, skipped: [] };
      for (const [i, r] of body.rows.entries()) {
        const name = (r.name || '').trim();
        const skip = (reason) => out.skipped.push({ row: i + 1, name, reason });
        if (!name) { skip('missing_name'); continue; }
        if (room <= 0) { skip('plan_limit'); continue; }
        const phone = normalizePhone(r.phone);
        if (phone) {
          const dup = await q(
            `SELECT 1 FROM leads l JOIN contacts c ON c.id = l.contact_id JOIN stages s ON s.id = l.stage_id
              WHERE c.phone = $1 AND s.kind = 'open' LIMIT 1`, [phone]);
          if (dup.rowCount) { skip('duplicate'); continue; }
        }
        const value = Number(String(r.value ?? '').replace(/[^0-9.]/g, '')) || 0;
        const contact = await findOrCreateContact(q, req, { name, phone, email: r.email, company: r.company });
        const source = (r.source || '').trim() || 'import';
        await insertLead(q, req, contact.id, name, { title: r.title, source, value, stage_id: body.stage_id }, auto ? await pickOwner(q, source) : owner);
        out.created += 1; room -= 1;
      }
      return out;
    });
    res.json(result);
  } catch (err) {
    if (err.code === '23503' || err.code === '23502') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

router.patch('/leads/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({ ...contactFields, ...dealFields }).partial().parse(req.body);
  if (body.owner_id !== undefined && !req.can('leads.assign')) throw new HttpError(403, 'Forbidden');
  req.assertAssignable(body.owner_id);
  const sets = []; const params = [id];
  const add = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  for (const k of ['source', 'value', 'expected_close', 'stage_id', 'owner_id']) if (body[k] !== undefined) add(k, body[k]);
  if (body.title !== undefined && (body.title || '').trim()) add('name', body.title.trim());
  const contactEdit = {};
  for (const k of ['name', 'phone', 'email', 'company']) if (body[k] !== undefined) contactEdit[k] = body[k];
  if (!sets.length && !Object.keys(contactEdit).length && !body.custom && body.lost_reason === undefined && body.lost_reason_code === undefined) throw new HttpError(400, 'Nothing to update');
  try {
    let customerId = null;
    await req.db(async (q) => {
      const cur = (await q(
        `SELECT l.stage_id, l.owner_id, l.contact_id, c.name AS contact_name, s.name AS stage_name, s.kind AS stage_kind, u.name AS owner_name
           FROM leads l JOIN stages s ON s.id = l.stage_id JOIN contacts c ON c.id = l.contact_id LEFT JOIN users u ON u.id = l.owner_id
          WHERE l.id = $1 AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2)) FOR UPDATE OF l`, [id, scope(req)])).rows[0];
      if (!cur) throw notFound();
      const stageChanged = body.stage_id !== undefined && body.stage_id !== cur.stage_id;
      const ownerChanged = body.owner_id !== undefined && (body.owner_id ?? null) !== cur.owner_id;
      if (stageChanged) sets.push('stage_changed_at = now()');
      const to = stageChanged ? (await q('SELECT name, kind FROM stages WHERE id = $1', [body.stage_id])).rows[0] : null;
      if (stageChanged && !to) throw new HttpError(400, 'Unknown stage or owner');
      const kind = to ? to.kind : cur.stage_kind;
      // Closing a deal as lost needs a reason; leaving the lost stage (reopening) clears it.
      if (kind === 'lost') {
        if (cur.stage_kind !== 'lost' && !body.lost_reason_code) throw new HttpError(400, 'Choose why this deal was lost');
        if (body.lost_reason_code) add('lost_reason_code', body.lost_reason_code);
        if (body.lost_reason !== undefined) add('lost_reason', body.lost_reason);
      } else if (cur.stage_kind === 'lost') { sets.push('lost_reason = NULL', 'lost_reason_code = NULL'); }
      if (kind !== cur.stage_kind) sets.push(kind === 'open' ? 'closed_at = NULL' : 'closed_at = now()');
      const custom = await sanitizeCustom(q, 'lead', body.custom);
      if (custom) add('custom', JSON.stringify(custom));
      sets.push('updated_at = now()');
      await q(`UPDATE leads SET ${sets.join(', ').replace(/custom = (\$\d+)/, 'custom = custom || $1::jsonb')} WHERE id = $1`, params);
      await updateContact(q, req, cur.contact_id, contactEdit);
      // Automatic history: who moved the lead between stages / reassigned it, and when.
      if (stageChanged) {
        await logActivity(q, req, id, 'stage_change', `${cur.stage_name} → ${to.name}`);
        if (kind === 'won' && cur.stage_kind !== 'won') {
          const owner = body.owner_id !== undefined ? body.owner_id : cur.owner_id;
          const made = await ensureCustomer(q, req.user.tenant_id, cur.contact_id, owner, req.user.id);
          if (made) customerId = made.id;
        }
      }
      if (ownerChanged) {
        const to = body.owner_id ? (await q('SELECT name FROM users WHERE id = $1', [body.owner_id])).rows[0] : null;
        await logActivity(q, req, id, 'owner_change', `${cur.owner_name || '—'} → ${to?.name || '—'}`);
        // The chat goes with the deal: it leaves the previous owner's list and lands with the new one
        // (or back with nobody, when the deal is left without an owner).
        await q(`UPDATE conversations SET assigned_to = $2 WHERE contact_id = $1 AND (assigned_to IS NOT DISTINCT FROM $3 OR assigned_to IS NULL)`,
          [cur.contact_id, body.owner_id || null, cur.owner_id]);
        if (body.owner_id && body.owner_id !== req.user.id) {
          await notify(q, req.user.tenant_id, body.owner_id, 'lead_assigned', body.name || cur.contact_name, { leadId: id });
        }
      }
    });
    res.json({ id, customer_id: customerId });
  } catch (err) {
    if (err.code === '23503' || err.code === '23502') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

router.delete('/leads/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const r = await req.db((q) => q('DELETE FROM leads WHERE id = $1 AND ($2::uuid[] IS NULL OR owner_id = ANY($2))', [id, scope(req)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Activity timeline ----
const visibleLead = async (q, req, id) => {
  const r = await q('SELECT 1 FROM leads WHERE id = $1 AND ($2::uuid[] IS NULL OR owner_id = ANY($2))', [id, scope(req)]);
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
  remind_minutes: z.number().int().min(0).max(10080).optional(), // how long before the task its reminder shows; default 15
});

const TASK_COLS = `t.id, t.type, t.title, t.notes, t.due_at, t.duration_min, t.done_at, t.lead_id, t.assigned_to, t.remind_minutes,
  c.name AS lead_name, u.name AS assignee_name`;

router.get('/tasks', async (req, res) => {
  const f = z.object({
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    status: z.enum(['open', 'done', 'all']).default('all'),
    lead_id: uuid.optional(),
    assigned_to: uuid.optional(),
  }).parse(req.query);

  const { rows } = await req.db((q) => q(
    `SELECT ${TASK_COLS} FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN contacts c ON c.id = l.contact_id JOIN users u ON u.id = t.assigned_to
      WHERE ($1::uuid[] IS NULL OR t.assigned_to = ANY($1))
        AND ($2::timestamptz IS NULL OR t.due_at >= $2) AND ($3::timestamptz IS NULL OR t.due_at < $3)
        AND ($4::text = 'all' OR ($4 = 'open' AND t.done_at IS NULL) OR ($4 = 'done' AND t.done_at IS NOT NULL))
        AND ($5::uuid IS NULL OR t.lead_id = $5)
        AND ($6::uuid IS NULL OR t.assigned_to = $6)
      ORDER BY t.due_at LIMIT 2000`, [scope(req), f.from || null, f.to || null, f.status, f.lead_id || null, f.assigned_to || null]));
  res.json(rows);
});

router.post('/tasks', async (req, res) => {
  const body = taskFields.parse(req.body);
  const assignee = req.can('leads.assign') && body.assigned_to ? body.assigned_to : req.user.id;
  req.assertAssignable(assignee);
  try {
    const row = await req.db(async (q) => {
      if (body.lead_id) await visibleLead(q, req, body.lead_id);
      const created = (await q(
        // A task entered for a time already past (logging a call that happened) does not pop up as a reminder.
        `INSERT INTO tasks (tenant_id, lead_id, assigned_to, created_by, type, title, notes, due_at, duration_min, remind_minutes, remind_at, popup_dismissed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, $8::timestamptz - make_interval(mins => $10), CASE WHEN $8::timestamptz < now() THEN now() END) RETURNING id`,
        [req.user.tenant_id, body.lead_id ?? null, assignee, req.user.id, body.type, body.title, body.notes ?? null,
          body.due_at, body.duration_min ?? null, body.remind_minutes ?? 15])).rows[0];
      if (assignee !== req.user.id) {
        await notify(q, req.user.tenant_id, assignee, 'task_assigned', body.title, { taskId: created.id, leadId: body.lead_id ?? null, dueAt: body.due_at });
      }
      return created;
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
  req.assertAssignable(body.assigned_to);
  const sets = []; const params = [id, scope(req)];
  const add = (sql, v) => { params.push(v); sets.push(sql.replace('?', `$${params.length}`)); };
  for (const k of ['title', 'type', 'due_at', 'duration_min', 'notes', 'lead_id', 'assigned_to', 'remind_minutes']) {
    if (body[k] !== undefined) add(`${k} = ?`, body[k]);
  }
  if (body.done !== undefined) sets.push(body.done ? 'done_at = COALESCE(done_at, now())' : 'done_at = NULL');
  // A moved task, or a new lead time, reminds again. (SET reads the row's old values, so the new ones are passed in.)
  if (body.due_at !== undefined || body.remind_minutes !== undefined) {
    params.push(body.due_at ?? null, body.remind_minutes ?? null);
    sets.push(`remind_at = COALESCE($${params.length - 1}::timestamptz, due_at) - make_interval(mins => COALESCE($${params.length}::int, remind_minutes))`, 'reminded_at = NULL', 'popup_dismissed_at = NULL');
  }
  if (!sets.length) throw new HttpError(400, 'Nothing to update');
  try {
    const row = await req.db(async (q) => {
      if (body.lead_id) await visibleLead(q, req, body.lead_id);
      const before = body.assigned_to ? (await q('SELECT assigned_to FROM tasks WHERE id = $1', [id])).rows[0] : null;
      const updated = (await q(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $1 AND ($2::uuid[] IS NULL OR assigned_to = ANY($2)) RETURNING id, title, due_at, lead_id`, params)).rows[0];
      if (updated && before && body.assigned_to !== before.assigned_to && body.assigned_to !== req.user.id) {
        await notify(q, req.user.tenant_id, body.assigned_to, 'task_assigned', updated.title, { taskId: id, leadId: updated.lead_id, dueAt: updated.due_at });
      }
      return updated;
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
  const r = await req.db((q) => q('DELETE FROM tasks WHERE id = $1 AND ($2::uuid[] IS NULL OR assigned_to = ANY($2))', [id, scope(req)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Reminders that pop up (always personal) ----
const DUE_NOW = `t.assigned_to = $1 AND t.done_at IS NULL AND t.popup_dismissed_at IS NULL AND t.remind_at <= now() AND t.due_at > now() - interval '7 days'`;
router.get('/reminders', async (req, res) => {
  const { rows } = await req.db((q) => q(
    `SELECT ${TASK_COLS} FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN contacts c ON c.id = l.contact_id JOIN users u ON u.id = t.assigned_to
      WHERE ${DUE_NOW} ORDER BY t.due_at LIMIT 10`, [req.user.id]));
  res.set('Cache-Control', 'no-store').json(rows);
});
// dismiss: stop showing it · snooze: show it again in a while
router.post('/tasks/:id/remind', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ action: z.enum(['dismiss', 'snooze']), minutes: z.number().int().min(1).max(10080).default(10) }).parse(req.body);
  const r = await req.db((q) => (b.action === 'dismiss'
    ? q('UPDATE tasks SET popup_dismissed_at = now() WHERE id = $1 AND assigned_to = $2', [id, req.user.id])
    : q('UPDATE tasks SET remind_at = now() + make_interval(mins => $3), reminded_at = now(), popup_dismissed_at = NULL WHERE id = $1 AND assigned_to = $2', [id, req.user.id, b.minutes])));
  if (!r.rowCount) throw notFound();
  res.json({ id });
});

// What each person wants by email: a reminder when a task is due, and a morning summary. Both off until they choose.
router.get('/me/alerts', async (req, res) => res.json((await req.db((q) => q('SELECT email_reminders, email_digest FROM users WHERE id = $1', [req.user.id]))).rows[0]));
router.put('/me/alerts', async (req, res) => {
  const b = z.object({ email_reminders: z.boolean(), email_digest: z.boolean() }).parse(req.body);
  await req.db((q) => q('UPDATE users SET email_reminders = $2, email_digest = $3 WHERE id = $1', [req.user.id, b.email_reminders, b.email_digest]));
  res.json(b);
});

// ---- Notifications (always personal) ----
router.get('/notifications', async (req, res) => {
  const data = await req.db(async (q) => ({
    unread: (await q('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id])).rows[0].n,
    items: (await q(
      `SELECT id, type, title, due_at, lead_id, task_id, read_at, created_at FROM notifications
        WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user.id])).rows,
  }));
  res.json(data);
});

router.post('/notifications/read', async (req, res) => {
  await req.db((q) => q('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]));
  res.json({ ok: true });
});

// ---- Dashboard ----
router.get('/dashboard', async (req, res) => {
  const me = scope(req);
  const pipelineId = uuid.optional().parse(req.query.pipeline_id) || null;
  // The figures follow a period (calendar days in the person's own time; open-ended means all time) and, for someone
  // who sees more than their own deals, one employee. Tasks stay personal and about now.
  const tz = tzOffset.parse(req.query.tz);
  const from = isDay(req.query.from) ? req.query.from : null;
  const to = isDay(req.query.to) ? req.query.to : null;
  const [start, end] = moments(from, to, tz);
  const own = uuid.optional().catch(undefined).parse(req.query.owner_id) || null;
  const WHO = '($1::uuid[] IS NULL OR l.owner_id = ANY($1)) AND ($2::uuid IS NULL OR l.owner_id = $2)';
  const ADDED = '($3::timestamptz IS NULL OR l.created_at >= $3) AND ($4::timestamptz IS NULL OR l.created_at < $4)';
  const CLOSED = '($3::timestamptz IS NULL OR l.stage_changed_at >= $3) AND ($4::timestamptz IS NULL OR l.stage_changed_at < $4)';
  const P = [me, own, start, end];
  const data = await req.db(async (q) => {
    // Where the deals stand now: not a matter of period.
    const byStage = (await q(
      `SELECT s.id, s.name, s.kind, count(l.id)::int AS count, COALESCE(sum(l.value), 0)::float AS value
         FROM stages s JOIN pipelines p ON p.id = s.pipeline_id AND (($3::uuid IS NULL AND p.is_default) OR p.id = $3)
         LEFT JOIN leads l ON l.stage_id = s.id AND ${WHO}
        GROUP BY s.id ORDER BY s.position`, [me, own, pipelineId])).rows;
    // Per employee: deals added in the period, and deals won in it.
    const byOwner = (await q(
      `SELECT u.id, COALESCE(u.name, '') AS name, count(*) FILTER (WHERE ${ADDED})::int AS count,
              count(*) FILTER (WHERE s.kind = 'won' AND ${CLOSED})::int AS won,
              COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won' AND ${CLOSED}), 0)::float AS won_value
         FROM leads l JOIN stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
        WHERE ${WHO} AND ((${ADDED}) OR (s.kind = 'won' AND ${CLOSED})) GROUP BY u.id, u.name ORDER BY count DESC, won DESC LIMIT 20`, P)).rows;
    const bySource = (await q(
      `SELECT l.source AS name, count(*)::int AS count FROM leads l
        WHERE ${WHO} AND ${ADDED} GROUP BY l.source ORDER BY count DESC LIMIT 10`, P)).rows;
    const month = (await q(
      `SELECT count(*) FILTER (WHERE ${ADDED})::int AS new_leads,
              count(*) FILTER (WHERE s.kind = 'won' AND ${CLOSED})::int AS won,
              COALESCE(sum(l.value) FILTER (WHERE s.kind = 'won' AND ${CLOSED}), 0)::float AS won_value,
              count(*) FILTER (WHERE s.kind = 'lost' AND ${CLOSED})::int AS lost
         FROM leads l JOIN stages s ON s.id = l.stage_id WHERE ${WHO}`, P)).rows[0];
    // "My" tasks for everyone: the dashboard is personal on this point.
    const tasks = (await q(
      `SELECT count(*) FILTER (WHERE due_at < now())::int AS overdue,
              count(*) FILTER (WHERE due_at >= now() AND due_at < now() + interval '24 hours')::int AS next_24h
         FROM tasks WHERE done_at IS NULL AND assigned_to = $1`, [req.user.id])).rows[0];
    // The tasks themselves: what is late and what is today, for me; and what is late in my team, for a manager.
    const taskList = (where, args, limit = 8) => q(
      `SELECT ${TASK_COLS} FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN contacts c ON c.id = l.contact_id JOIN users u ON u.id = t.assigned_to
        WHERE t.done_at IS NULL AND ${where} ORDER BY t.due_at LIMIT ${limit}`, args).then((r) => r.rows);
    const day = z.string().regex(/^[+-]\d{2}:\d{2}$/).catch('+00:00').parse(req.query.tz); // the browser's offset, so "today" is the person's day
    const myTasks = {
      overdue: await taskList('t.assigned_to = $1 AND t.due_at < now()', [req.user.id]),
      today: await taskList(`t.assigned_to = $1 AND t.due_at >= now() AND (t.due_at AT TIME ZONE $2::interval)::date = (now() AT TIME ZONE $2::interval)::date`, [req.user.id, day]),
      team: req.scopeIds === null || (req.scopeIds && req.scopeIds.length > 1)
        ? await taskList('t.assigned_to <> $1 AND ($2::uuid[] IS NULL OR t.assigned_to = ANY($2)) AND t.due_at < now()', [req.user.id, req.scopeIds ?? null]) : [],
    };
    // New leads per day across the period, days without leads included. All time, or a very long period, shows its
    // last stretch: a year at most, and the last 30 days when no period is chosen.
    const lastDay = to || todayAt(tz);
    let firstDay = from || addDays(lastDay, -29);
    if (firstDay > lastDay) firstDay = lastDay;
    if (addDays(firstDay, 365) < lastDay) firstDay = addDays(lastDay, -365);
    const trend = (await q(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, count(l.id)::int AS count
         FROM generate_series($3::date::timestamp, $4::date::timestamp, interval '1 day') d
         LEFT JOIN leads l ON l.created_at >= (d AT TIME ZONE $5::interval) AND l.created_at < ((d + interval '1 day') AT TIME ZONE $5::interval) AND ${WHO}
        GROUP BY d ORDER BY d`, [me, own, firstDay, lastDay, tz])).rows;
    // Deals closed in the period, won or lost, beside what is open now.
    const outcome = { open: 0, won: 0, lost: 0 };
    for (const r of (await q(
      `SELECT s.kind, count(*)::int AS n FROM leads l JOIN stages s ON s.id = l.stage_id
        WHERE ${WHO} AND (s.kind = 'open' OR (${CLOSED})) GROUP BY s.kind`, P)).rows) outcome[r.kind] = r.n;
    const lostReasons = (await q(
      `SELECT COALESCE(l.lost_reason_code, 'other') AS code, count(*)::int AS count FROM leads l JOIN stages s ON s.id = l.stage_id
        WHERE s.kind = 'lost' AND ${WHO} AND ${CLOSED} GROUP BY 1 ORDER BY count DESC`, P)).rows;
    return { byStage, byOwner, bySource, month, tasks, myTasks, trend, outcome, lostReasons };
  });
  res.json(data);
});

// A few numbers that change whenever something new arrives. The app asks for this every few seconds while it is
// on screen and reloads a list only when its number moved, instead of re-fetching whole lists on a timer.
router.get('/pulse', async (req, res) => {
  const r = (await req.db((q) => q(
    `SELECT (SELECT count(*) FROM intake_items WHERE status = 'new')::int AS waiting,
            (SELECT count(*) || ':' || COALESCE(max(updated_at)::text, '') FROM intake_items) AS intake, -- updated_at also moves when a new message joins an existing item
            (SELECT COALESCE(max(last_message_at)::text, '') || ':' || COALESCE(sum(unread), 0) FROM conversations) AS inbox,
            -- unread messages in the conversations this person can see (their own and their team's, or all for a manager)
            (SELECT COALESCE(sum(cv.unread), 0)::int FROM conversations cv WHERE ${CONV_VISIBLE} AND NOT EXISTS (SELECT 1 FROM contacts ic WHERE ic.id = cv.contact_id AND ic.wa_ignored)) AS unread,
            (SELECT count(*) || ':' || COALESCE(max(updated_at)::text, '') FROM leads) AS leads,
            -- reminders waiting to pop up for this person, and quotes waiting for their approval
            (SELECT count(*) || ':' || COALESCE(max(t.remind_at)::text, '') FROM tasks t WHERE ${DUE_NOW.replace('$1', '$2')}) AS due,
            (SELECT count(*)::int FROM quotes qt WHERE qt.approval = 'pending' AND qt.created_by IN ${decidesFor('$2')}) AS approvals,
            (SELECT count(*)::int FROM contracts ct WHERE ct.approval = 'pending' AND ct.status = 'active' AND ct.created_by IN ${decidesFor('$2')}) AS contract_approvals`, [req.scopeIds ?? null, req.user.id]))).rows[0];
  res.set('Cache-Control', 'no-store').json({ waiting: req.can('leads.create') ? r.waiting : 0, unread: r.unread, intake: `${r.waiting}:${r.intake}`, inbox: r.inbox, leads: r.leads, due: r.due, approvals: r.approvals, contract_approvals: r.contract_approvals });
});

export default router;
