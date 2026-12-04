// Review queue: incoming people from channels that do not give enough to be a deal yet. A user completes the
// details and moves one to a pipeline (keeping where it came from), or dismisses it.
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { MEDIA_DIR } from '../lib/media.js';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { assertLeadSlot } from '../lib/limits.js';
import { findOrCreateContact } from '../lib/contacts.js';
import { insertLead } from './crm.js';
import { CHANNEL_SOURCE } from '../lib/intake.js';
import { inboundDomain, inboundCode, DEFAULT_EMAIL_INTAKE } from '../lib/inbound-mail.js';

const router = Router();
const uuid = z.string().uuid();
const text = (max) => z.string().trim().max(max).nullish();
const COLS = `i.id, i.channel, i.status, i.name, i.phone, i.email, i.body, i.source_label, i.source_url, i.messages, i.lead_id, i.created_at, i.updated_at, i.handled_at, u.name AS handled_by_name,
  COALESCE((SELECT json_agg(json_build_object('id', f.id, 'name', f.name, 'size', f.size) ORDER BY f.created_at) FROM intake_files f WHERE f.item_id = i.id), '[]') AS files`;
const review = requirePermission('leads.create');

router.get('/intake', review, async (req, res) => {
  const f = z.object({ status: z.enum(['new', 'converted', 'ignored']).default('new'), channel: z.string().max(40).optional() }).parse(req.query);
  const out = await req.db(async (q) => ({
    items: (await q(`SELECT ${COLS} FROM intake_items i LEFT JOIN users u ON u.id = i.handled_by
                      WHERE i.status = $1 AND ($2::text IS NULL OR i.channel = $2) ORDER BY i.updated_at DESC LIMIT 300`, [f.status, f.channel || null])).rows,
    waiting: (await q("SELECT count(*)::int AS n FROM intake_items WHERE status = 'new'")).rows[0].n,
  }));
  res.json(out);
});

router.get('/intake/count', async (req, res) => {
  if (!req.can('leads.create')) return res.json({ waiting: 0 });
  res.json({ waiting: (await req.db((q) => q("SELECT count(*)::int AS n FROM intake_items WHERE status = 'new'"))).rows[0].n });
});

// Fill in what the channel did not give (a phone number asked for in a reply, a corrected name).
router.patch('/intake/:id', review, async (req, res) => {
  const b = z.object({ name: text(160), phone: text(40), email: text(160) }).parse(req.body);
  const r = await req.db((q) => q("UPDATE intake_items SET name = $2, phone = $3, email = $4 WHERE id = $1 AND status = 'new'",
    [uuid.parse(req.params.id), b.name || null, b.phone || null, b.email || null]));
  if (!r.rowCount) throw notFound();
  res.json({ ok: true });
});

router.post('/intake/:id/convert', review, async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({
    name: z.string().trim().min(1).max(160), phone: text(40), email: text(160), company: text(160), title: text(160),
    value: z.coerce.number().min(0).max(1e11).optional(), stage_id: uuid.optional(), pipeline_id: uuid.optional(), owner_id: uuid.nullish(),
  }).parse(req.body);
  // Same rule as creating a deal by hand: only people who may assign can hand it to someone else.
  const owner = req.can('leads.assign') && b.owner_id !== undefined ? b.owner_id : req.user.id;
  req.assertAssignable(owner);
  try {
    const out = await req.db(async (q) => {
      const item = (await q("SELECT * FROM intake_items WHERE id = $1 AND status = 'new' FOR UPDATE", [id])).rows[0];
      if (!item) throw notFound();
      await assertLeadSlot(q);
      const contact = await findOrCreateContact(q, req, b);
      const leadId = await insertLead(q, req, contact.id, b.name, { title: b.title, source: CHANNEL_SOURCE[item.channel], value: b.value, stage_id: b.stage_id, pipeline_id: b.pipeline_id }, owner);
      await q('UPDATE leads SET source_detail = $2, source_url = $3 WHERE id = $1', [leadId, item.source_label, item.source_url]);
      // What they wrote stays on the deal as its first note.
      const files = (await q('SELECT name FROM intake_files WHERE item_id = $1 ORDER BY created_at', [id])).rows.map((f) => f.name);
      const note = [item.source_label, item.source_url, item.body, files.length ? `📎 ${files.join(', ')}` : ''].filter(Boolean).join('\n\n');
      if (note) await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'note',$4)", [req.user.tenant_id, leadId, req.user.id, note.slice(0, 5000)]);
      await q("UPDATE intake_items SET status = 'converted', lead_id = $2, handled_by = $3, handled_at = now(), name = $4, phone = $5, email = $6 WHERE id = $1",
        [id, leadId, req.user.id, b.name, b.phone || null, b.email || null]);
      return { lead_id: leadId, contact_reused: contact.reused };
    });
    res.status(201).json(out);
  } catch (err) {
    if (err.code === '23503' || err.code === '23502') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

const mark = (from, to) => async (req, res) => {
  const r = await req.db((q) => q(`UPDATE intake_items SET status = $2, handled_by = $3, handled_at = now() WHERE id = $1 AND status = $4`,
    [uuid.parse(req.params.id), to, req.user.id, from]));
  if (!r.rowCount) throw notFound();
  res.json({ ok: true });
};
router.post('/intake/:id/ignore', review, mark('new', 'ignored'));
router.post('/intake/:id/restore', review, async (req, res, next) => {
  try { await mark('ignored', 'new')(req, res); }
  catch (err) { next(err.code === '23505' ? new HttpError(409, 'This person already has a newer message waiting for review') : err); }
});

// A file that came with a message. Always sent as a download, never opened inside the app, whatever its type.
router.get('/intake/files/:id', review, async (req, res) => {
  const f = (await req.db((q) => q('SELECT name, path FROM intake_files WHERE id = $1', [uuid.parse(req.params.id)]))).rows[0];
  const file = path.join(MEDIA_DIR, f?.path || '');
  if (!f || !f.path.startsWith(`${req.user.tenant_id}${path.sep}`) || !fs.existsSync(file)) throw notFound();
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(file).pipe(res);
});

// ---- Email as a source: the company's private forwarding address ----
const emailView = async (req) => {
  const domain = inboundDomain();
  const cfg = await req.db(async (q) => ({ ...DEFAULT_EMAIL_INTAKE, ...((await q("SELECT value FROM tenant_settings WHERE key = 'email_intake'")).rows[0]?.value || {}) }));
  return { available: Boolean(domain), address: domain ? `leads-${await inboundCode(req.user.tenant_id)}@${domain}` : null, enabled: cfg.enabled, subject_filter: cfg.subject_filter, mode: cfg.mode };
};
router.get('/settings/email-intake', async (req, res) => res.json(await emailView(req)));
router.put('/settings/email-intake', requirePermission('integrations.manage'), async (req, res) => {
  const b = z.object({ enabled: z.boolean(), subject_filter: z.string().trim().max(120).default(''), mode: z.enum(['review', 'pipeline']).default('review') }).parse(req.body);
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'email_intake', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(b)]));
  res.json(await emailView(req));
});

export default router;
