import express, { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { systemQuery, withTenant } from '../db/index.js';
import { config } from '../lib/config.js';
import { sendMail, mailConfigured } from '../lib/mailer.js';
import { notify } from '../lib/contacts.js';

const router = Router();
const uuid = z.string().uuid();
const MB = 1024 * 1024;
const FILE_MAX = 25 * MB;        // one file
const ATTACH_MAX = 15 * MB;      // what one email may carry; above it the links go instead
export const KINDS = ['brochure', 'presentation', 'features', 'pricelist', 'other'];
const OFFICE = { pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
// Decided from the bytes, not from what the sender claims. Only PDFs and pictures are ever shown in place.
const sniff = (buf, name) => {
  const hex = buf.subarray(0, 12).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex.startsWith('89504e47')) return 'image/png';
  if (hex.startsWith('25504446')) return 'application/pdf';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp';
  if (hex.startsWith('504b0304')) return OFFICE[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';
  return 'application/octet-stream';
};
const INLINE = /^(image\/(jpeg|png|webp)|application\/pdf)$/;
const sendFile = (res, row) => res.set({
  'Content-Type': row.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
  'Content-Disposition': `${INLINE.test(row.mime) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
}).send(row.data);
const baseUrl = (req) => config.publicUrl || `${req.protocol}://${req.get('host')}`;
const usage = async (q, tenantId) => ({
  used: Number((await q('SELECT COALESCE(sum(size), 0)::bigint AS n FROM library_files')).rows[0].n),
  max: (await systemQuery('SELECT library_mb FROM tenants WHERE id = $1', [tenantId])).rows[0].library_mb * MB,
});
const COLS = `f.id, f.title, f.description, f.kind, f.product_id, p.name AS product_name, f.name, f.mime, f.size, f.created_at, u.name AS by_name,
  (SELECT count(*)::int FROM library_shares s WHERE s.file_id = f.id) AS sent,
  (SELECT count(*)::int FROM library_shares s WHERE s.file_id = f.id AND s.opens > 0) AS opened`;
const FROM = 'library_files f LEFT JOIN products p ON p.id = f.product_id LEFT JOIN users u ON u.id = f.uploaded_by';
const meta = z.object({
  title: z.string().trim().min(1).max(160), description: z.string().trim().max(500).optional(),
  kind: z.enum(KINDS).default('brochure'), product_id: z.union([uuid, z.literal('')]).optional(),
});

router.get('/library', async (req, res) => {
  res.json(await req.db(async (q) => ({
    files: (await q(`SELECT ${COLS} FROM ${FROM} ORDER BY p.name NULLS FIRST, f.created_at DESC`)).rows,
    usage: await usage(q, req.user.tenant_id), file_max: FILE_MAX, can_email: await mailConfigured(),
  })));
});

// The file travels as the request body itself; what it is called and what it is about ride in the address.
router.post('/library', requirePermission('products.manage'), express.raw({ type: () => true, limit: FILE_MAX }), async (req, res) => {
  const f = meta.extend({ name: z.string().trim().min(1).max(200) }).parse(req.query);
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Choose a file');
  try {
    const row = await req.db(async (q) => {
      const use = await usage(q, req.user.tenant_id);
      if (use.used + req.body.length > use.max) throw new HttpError(400, 'The library is full');
      return (await q(
        `INSERT INTO library_files (tenant_id, product_id, title, description, kind, name, mime, size, data, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [req.user.tenant_id, f.product_id || null, f.title, f.description || null, f.kind, f.name.replace(/[\\/\x00-\x1f]/g, '_'), sniff(req.body, f.name), req.body.length, req.body, req.user.id])).rows[0];
    });
    res.status(201).json(row);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown product');
    throw err;
  }
});

router.patch('/library/:id', requirePermission('products.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id); const b = meta.parse(req.body);
  try {
    const n = (await req.db((q) => q('UPDATE library_files SET title = $2, description = $3, kind = $4, product_id = $5 WHERE id = $1',
      [id, b.title, b.description || null, b.kind, b.product_id || null]))).rowCount;
    if (!n) throw notFound();
    res.json({ id });
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown product');
    throw err;
  }
});

router.delete('/library/:id', requirePermission('products.manage'), async (req, res) => {
  const n = (await req.db((q) => q('DELETE FROM library_files WHERE id = $1', [uuid.parse(req.params.id)]))).rowCount;
  if (!n) throw notFound();
  res.status(204).end();
});

router.get('/library/:id/file', async (req, res) => {
  const row = (await req.db((q) => q('SELECT name, mime, data FROM library_files WHERE id = $1', [uuid.parse(req.params.id)]))).rows[0];
  if (!row) throw notFound();
  sendFile(res, row);
});

// What this client has already been sent, and whether they opened it.
router.get('/leads/:id/materials', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    const lead = (await q(
      `SELECT l.id, c.name, c.phone, c.email FROM leads l JOIN contacts c ON c.id = l.contact_id
        WHERE l.id = $1 AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2))`, [id, req.scopeIds])).rows[0];
    if (!lead) throw notFound();
    const sent = (await q(
      `SELECT s.id, s.file_id, f.title, s.channel, s.created_at, u.name AS by_name, s.opens, s.first_opened_at, s.last_opened_at
         FROM library_shares s JOIN library_files f ON f.id = s.file_id LEFT JOIN users u ON u.id = s.created_by
        WHERE s.lead_id = $1 ORDER BY s.created_at DESC LIMIT 100`, [id])).rows;
    return { lead, sent };
  }));
});

// Hands files to a client: a link of their own for each file (so opening it can be seen), and for email the message itself.
router.post('/library/share', requirePermission('leads.edit'), async (req, res) => {
  const b = z.object({
    file_ids: z.array(uuid).min(1).max(10), lead_id: uuid.optional(), channel: z.enum(['link', 'whatsapp', 'email']),
    subject: z.string().trim().max(200).optional(), message: z.string().trim().max(3000).optional(), attach: z.boolean().default(true),
  }).parse(req.body);
  const ids = [...new Set(b.file_ids)];
  const out = await req.db(async (q) => {
    const lead = b.lead_id ? (await q(
      `SELECT l.id, c.name, c.email FROM leads l JOIN contacts c ON c.id = l.contact_id
        WHERE l.id = $1 AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2))`, [b.lead_id, req.scopeIds])).rows[0] : null;
    if (b.lead_id && !lead) throw notFound();
    const withData = b.channel === 'email' && b.attach;
    const found = (await q(`SELECT id, title, name, mime, size${withData ? ', data' : ''} FROM library_files WHERE id = ANY($1)`, [ids])).rows;
    if (found.length !== ids.length) throw new HttpError(400, 'Unknown file');
    const files = ids.map((id) => found.find((x) => x.id === id)); // in the order they were picked
    if (b.channel === 'email') {
      if (!lead) throw new HttpError(400, 'Choose the client first');
      if (!lead.email) throw new HttpError(400, 'This client has no email address');
      if (!(await mailConfigured())) throw new HttpError(400, 'Email is not set up');
    }
    const links = [];
    for (const f of files) {
      const token = crypto.randomBytes(18).toString('base64url');
      await q('INSERT INTO library_shares (tenant_id, file_id, lead_id, token, channel, created_by) VALUES ($1,$2,$3,$4,$5,$6)',
        [req.user.tenant_id, f.id, lead?.id || null, token, b.channel, req.user.id]);
      links.push({ file_id: f.id, title: f.title, url: `${baseUrl(req)}/m/${token}` });
    }
    if (lead) await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'material_sent',$4)",
      [req.user.tenant_id, lead.id, req.user.id, `${files.map((f) => f.title).join('، ')} · ${b.channel}`]);
    return { lead, files, links };
  });
  let attached = false;
  if (b.channel === 'email') {
    attached = b.attach && out.files.reduce((n, f) => n + f.size, 0) <= ATTACH_MAX;
    const list = out.links.map((l) => `${l.title}\n${l.url}`).join('\n\n');
    await sendMail({
      to: out.lead.email, replyTo: req.user.email, subject: b.subject || out.files.map((f) => f.title).join(' · '),
      text: [b.message, attached ? null : list, req.user.name].filter(Boolean).join('\n\n'),
      attachments: attached ? out.files.map((f) => ({ filename: f.name, content: f.data, contentType: f.mime })) : undefined,
    });
  }
  res.status(201).json({ links: out.links, attached });
});

export default router;

// ---- The client's side: no sign-in, only the link ----
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sizeText = (n) => (n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|telegram|curl|wget|python|headless/i;
const byToken = (token, cols) => systemQuery(
  `SELECT ${cols} FROM library_shares s JOIN library_files f ON f.id = s.file_id JOIN tenants t ON t.id = s.tenant_id
    WHERE s.token = $1 AND t.status = 'active'`, [token]);

export const publicLibrary = Router();

// A small page first, so a chat app's link preview shows a title and does not count as the client opening the file.
publicLibrary.get('/:token', async (req, res) => {
  const row = (await byToken(String(req.params.token).slice(0, 64),
    `f.title, f.description, f.mime, f.size, s.tenant_id, t.name AS tenant_name,
     (SELECT value FROM tenant_settings ts WHERE ts.tenant_id = s.tenant_id AND ts.key = 'company') AS company,
     (SELECT value FROM tenant_settings ts WHERE ts.tenant_id = s.tenant_id AND ts.key = 'branding') AS branding`)).rows[0];
  if (!row) return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font-family:sans-serif;text-align:center;margin-top:20vh">هذا الرابط غير متاح · This link is not available</p>');
  const company = row.company?.name || row.tenant_name;
  const logo = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(row.branding?.logo || '') ? row.branding.logo : null;
  const type = row.mime === 'application/pdf' ? 'PDF' : row.mime.startsWith('image/') ? 'Image' : 'File';
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(row.title)} · ${esc(company)}</title><meta property="og:title" content="${esc(row.title)}"><meta property="og:description" content="${esc(company)}">
<style>*{box-sizing:border-box}body{margin:0;padding:16px;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#f3f1f8;color:#1e1b2e;display:grid;place-items:center;min-height:100vh}
.card{background:#fff;border-radius:16px;box-shadow:0 10px 40px rgba(30,27,46,.12);padding:36px 28px;width:100%;max-width:420px;text-align:center}
.logo{max-height:56px;max-width:180px;margin-bottom:10px}.co{font-size:14px;color:#6b6780;margin:0 0 22px}h1{font-size:22px;margin:0 0 8px;line-height:1.4}
.desc{color:#4a4660;font-size:15px;line-height:1.7;margin:0 0 6px;white-space:pre-line}.meta{color:#8b879c;font-size:13px;margin:10px 0 24px}
a.btn{display:block;background:#4b2fa8;color:#fff;text-decoration:none;font-weight:600;font-size:17px;padding:14px;border-radius:10px}a.btn:focus-visible{outline:3px solid #b9a8f0;outline-offset:2px}</style></head>
<body><main class="card">${logo ? `<img class="logo" src="${logo}" alt="">` : ''}<p class="co">${esc(company)}</p><h1>${esc(row.title)}</h1>
${row.description ? `<p class="desc">${esc(row.description)}</p>` : ''}<p class="meta" dir="ltr">${type} · ${sizeText(row.size)}</p>
<a class="btn" href="/m/${esc(req.params.token)}/file">فتح الملف · Open</a></main></body></html>`);
});

publicLibrary.get('/:token/file', async (req, res) => {
  const row = (await byToken(String(req.params.token).slice(0, 64),
    'f.name, f.mime, f.data, f.title, s.id, s.tenant_id, s.lead_id, s.created_by, s.opens')).rows[0];
  if (!row) return res.status(404).end();
  if (!BOT.test(req.get('user-agent') || '')) {
    await systemQuery('UPDATE library_shares SET opens = opens + 1, first_opened_at = COALESCE(first_opened_at, now()), last_opened_at = now() WHERE id = $1', [row.id]);
    // The first time a client opens what they were sent, the person who sent it hears about it.
    if (!row.opens && row.lead_id) await withTenant(row.tenant_id, async (q) => {
      await q("INSERT INTO activities (tenant_id, lead_id, type, body) VALUES ($1,$2,'material_opened',$3)", [row.tenant_id, row.lead_id, row.title]);
      if (row.created_by) await notify(q, row.tenant_id, row.created_by, 'material_opened', row.title, { leadId: row.lead_id });
    });
  }
  sendFile(res, row);
});
