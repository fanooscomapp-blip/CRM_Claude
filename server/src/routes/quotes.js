import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import sanitizeHtml from 'sanitize-html';
import { getRule, topDiscount, managersOf, approvalState, decidesFor } from '../lib/approvals.js';
import { notify } from '../lib/contacts.js';
import { systemQuery } from '../db/index.js';

const router = Router();
const uuid = z.string().uuid();
const text = (max) => z.string().trim().max(max).nullish();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const scope = (req) => req.scopeIds;

// ---- Company details shown on quotes ----
// name / address / quote_terms are the Arabic wording; the _en ones print on quotes written in English.
const COMPANY_DEFAULT = { name: '', name_en: '', address: '', address_en: '', phone: '', email: '', tax_number: '', currency: 'EGP', tax_rate: 0, quote_terms: '', quote_terms_en: '', cr_number: '', signatory: '', signatory_en: '', bank: '', contact_name: '', contact_phone: '', contact_email: '' };
export const getCompany = async (q) => ({ ...COMPANY_DEFAULT, ...((await q("SELECT value FROM tenant_settings WHERE key = 'company'")).rows[0]?.value || {}) });

router.get('/settings/company', async (req, res) => {
  const c = await req.db(getCompany);
  res.json({ ...c, name: c.name || req.user.tenant_name, week_start: req.user.week_start ?? 0 });
});

router.put('/settings/company', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({
    name: z.string().trim().max(160).default(''), address: z.string().trim().max(300).default(''), phone: z.string().trim().max(60).default(''),
    email: z.string().trim().max(160).default(''), tax_number: z.string().trim().max(60).default(''),
    currency: z.string().trim().min(1).max(8).default('EGP'), tax_rate: z.coerce.number().min(0).max(100).default(0),
    quote_terms: z.string().trim().max(2000).default(''),
    name_en: z.string().trim().max(160).default(''), address_en: z.string().trim().max(300).default(''), quote_terms_en: z.string().trim().max(2000).default(''),
    // What a contract needs about the company itself.
    cr_number: z.string().trim().max(60).default(''), signatory: z.string().trim().max(160).default(''), signatory_en: z.string().trim().max(160).default(''),
    // Where clients transfer money to: free text, one detail per line. Printed in contracts and wherever a quote asks for it.
    bank: z.string().trim().max(1500).default(''),
    // The person clients deal with on the company's side (a contract's contact table); empty falls back to the company's phone and email.
    contact_name: z.string().trim().max(160).default(''), contact_phone: z.string().trim().max(40).default(''), contact_email: z.string().trim().max(200).default(''),
  }).parse(req.body);
  // The day the week starts on is the company's too, but it lives on the company itself, not in the quote details.
  const weekStart = z.coerce.number().int().refine((n) => [0, 1, 6].includes(n)).optional().catch(undefined).parse(req.body?.week_start);
  if (weekStart !== undefined && weekStart !== req.user.week_start) await systemQuery('UPDATE tenants SET week_start = $2 WHERE id = $1', [req.user.tenant_id, weekStart]);
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'company', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(b)]));
  res.json({ ...b, week_start: weekStart ?? req.user.week_start ?? 0 });
});

const short = (max) => z.string().trim().max(max).default('');
// ---- Quote template: the company's own document, built from sections ----
// A "text" section is rich text written by the company (cover, features, terms...); the "financial" section is the
// priced table the system calculates. Section HTML comes from users, so it is cleaned here and only cleaned HTML is stored.
const CLEAN = {
  allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'blockquote', 'ul', 'ol', 'li',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'font'],
  allowedAttributes: { '*': ['style', 'dir', 'align'], th: ['style', 'dir', 'align', 'colspan', 'rowspan'], td: ['style', 'dir', 'align', 'colspan', 'rowspan'], font: ['color', 'size'] },
  allowedStyles: { '*': {
    'text-align': [/^(left|right|center|justify|start|end)$/], color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/], 'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/],
    'font-size': [/^\d{1,3}(\.\d+)?(px|pt|em|rem|%)$/], 'font-weight': [/^(bold|normal|[1-9]00)$/], width: [/^\d{1,4}(\.\d+)?(px|%|mm)$/],
    'margin-top': [/^\d{1,3}(px|pt|mm)$/], 'margin-bottom': [/^\d{1,3}(px|pt|mm)$/], 'padding': [/^\d{1,3}(px|pt|mm)$/], 'border': [/^\d(px)? solid #[0-9a-f]{3,8}$/i],
  } },
  allowedSchemes: [], disallowedTagsMode: 'discard',
};
export const cleanHtml = (html) => sanitizeHtml(html || '', CLEAN);
const TEMPLATE_DEFAULT = { accent: '#0E3A45', logo: null, sections: [] }; // no sections = the plain one-page quote
const getTemplate = async (q) => ({ ...TEMPLATE_DEFAULT, ...((await q("SELECT value FROM tenant_settings WHERE key = 'quote_template'")).rows[0]?.value || {}) });

router.get('/settings/quote-template', async (req, res) => res.json(await req.db(getTemplate)));

router.put('/settings/quote-template', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0E3A45'),
    logo: z.string().max(600000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The logo must be a PNG, JPG or WebP image').nullable().default(null),
    sections: z.array(z.object({
      id: z.string().regex(/^[a-z0-9-]{1,40}$/), kind: z.enum(['text', 'financial', 'product_features']), title: z.string().trim().max(120).default(''), title_en: z.string().trim().max(120).default(''),
      enabled: z.boolean().default(true), new_page: z.boolean().default(true), center: z.boolean().default(false),
      html: z.string().max(100000).default(''), html_en: z.string().max(100000).default(''), // Arabic and English versions of the same section
    })).max(12),
    // How the priced page looks and reads: layout, which columns show and what they are called, numbering, footer, signature.
    opts: z.object({
      layout: z.enum(['classic', 'modern', 'minimal']).default('classic'),
      title: short(60), title_en: short(60),
      number_prefix: z.string().trim().max(12).regex(/^[\w\-/. ]*$/).default(''), number_pad: z.number().int().min(0).max(6).default(0),
      number_emp: z.boolean().default(false), number_year: z.boolean().default(false), number_sep: z.enum(['-', '/', '.', '']).default('-'),
      valid_days: z.number().int().min(0).max(365).default(0),
      cols: z.object({ num: z.boolean().default(true), qty: z.boolean().default(true), price: z.boolean().default(true), disc: z.boolean().default(true), total: z.boolean().default(true) }).prefault({}),
      labels: z.object(Object.fromEntries(['item', 'qty', 'price', 'disc', 'total'].flatMap((k) => [[k, short(40)], [`${k}_en`, short(40)]]))).prefault({}),
      period: z.enum(['none', 'year', 'month']).default('none'),
      show: z.object({ tax_number: z.boolean().default(true), validity: z.boolean().default(true), notes: z.boolean().default(true), prepared_by: z.boolean().default(true),
        address: z.boolean().default(true), phone: z.boolean().default(true), email: z.boolean().default(true), client_phone: z.boolean().default(true), client_email: z.boolean().default(false) }).prefault({}),
      footer: short(300), footer_en: short(300), contact_place: z.enum(['footer', 'header', 'none']).default('footer'),
      cover: z.enum(['none', 'frame', 'band', 'block']).default('none'), cover_sub: short(140), cover_sub_en: short(140),
      signature: z.enum(['none', 'line', 'image']).default('none'), signature_name: short(80), signature_name_en: short(80),
      signature_img: z.string().max(400000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'The signature must be a PNG, JPG or WebP image').nullable().default(null),
    }).optional(),
  }).parse(req.body);
  if (b.sections.length && b.sections.filter((x) => x.kind === 'financial').length !== 1) throw new HttpError(400, 'The template needs exactly one financial section');
  if (b.sections.filter((x) => x.kind === 'product_features').length > 1) throw new HttpError(400, 'The template can have one product features section');
  if (new Set(b.sections.map((x) => x.id)).size !== b.sections.length) throw new HttpError(400, 'Duplicate section');
  const value = { ...b, sections: b.sections.map((x) => ({ ...x, html: cleanHtml(x.html), html_en: cleanHtml(x.html_en) })) };
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'quote_template', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(value)]));
  res.json(value);
});

// The number a quote is issued under, built from the company's numbering choices: prefix, the employee's code, the
// year, then the company-wide counter. Null when nothing is set up, so the quote shows as the plain "#12".
// (The same rule lives in the client's quoteTemplate.js for the live preview.)
export function quoteRef(opts, seq, code, year) {
  const o = opts || {};
  if (!o.number_prefix && !o.number_pad && !o.number_emp && !o.number_year) return null;
  const sep = o.number_sep ?? '-';
  const parts = [o.number_emp && code ? code : null, o.number_year ? String(year) : null, String(seq).padStart(o.number_pad || 0, '0')].filter(Boolean);
  return `${o.number_prefix || ''}${parts.join(sep)}`;
}

// ---- Approvals ----
router.get('/settings/approvals', async (req, res) => res.json(await req.db(getRule)));
router.put('/settings/approvals', requirePermission('settings.manage'), async (req, res) => {
  const limit = z.number().min(0).max(1e12).nullable().default(null);
  const b = z.object({ mode: z.enum(['off', 'always', 'rules']), discount_over: limit, total_over: limit }).parse(req.body);
  if (b.mode === 'rules' && b.discount_over == null && b.total_over == null) throw new HttpError(400, 'Set a discount or a total for the rule');
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'approvals', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify({ quotes: b })]));
  res.json(b);
});

// Who decides on a quote: any manager above its author, and the account's administrator.
const decides = (req, chain) => Boolean(req.user.is_system) || chain.some((m) => m.id === req.user.id);

// Quotes waiting for this person's decision: pending ones written by anyone below them.
router.get('/approvals', async (req, res) => {
  const { rows } = await req.db((q) => q(
    `SELECT qt.id, qt.seq, qt.ref, qt.total::float AS total, qt.currency, qt.discount_pct::float AS discount_pct, qt.approval_requested_at, qt.lead_id,
            c.name AS contact_name, co.name AS company_name, u.name AS created_by_name
       FROM quotes qt JOIN leads l ON l.id = qt.lead_id JOIN contacts c ON c.id = l.contact_id LEFT JOIN companies co ON co.id = c.company_id JOIN users u ON u.id = qt.created_by
      WHERE qt.approval = 'pending' AND qt.created_by IN ${decidesFor('$1')} ORDER BY qt.approval_requested_at`, [req.user.id]));
  res.json(rows);
});

// request (by whoever works on the quote) · approve / reject (by a manager above its author)
router.post('/quotes/:id/approval', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ action: z.enum(['request', 'approve', 'reject']), note: z.string().trim().max(300).nullish() }).parse(req.body);
  await req.db(async (q) => {
    const cur = await loadQuote(q, req, id);
    const label = `${cur.ref || `#${cur.seq}`} · ${cur.company_name || cur.contact_name} · ${Number(cur.total).toLocaleString('en')} ${cur.currency}`;
    const log = (text) => q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'quote_approval',$4)", [req.user.tenant_id, cur.lead_id, req.user.id, text]);
    if (b.action === 'request') {
      if (!req.can('leads.edit')) throw new HttpError(403, 'Forbidden');
      if (!['needed', 'rejected'].includes(cur.approval_state)) throw new HttpError(409, 'This quote does not need an approval now');
      await q("UPDATE quotes SET approval = 'pending', approval_requested_at = now(), approval_by = NULL, approval_at = NULL, approval_note = NULL WHERE id = $1", [id]);
      const to = (await managersOf(q, cur.created_by)).find((m) => m.is_active);
      if (to) await notify(q, req.user.tenant_id, to.id, 'approval_request', label, { leadId: cur.lead_id });
      await log(`${cur.ref || `#${cur.seq}`}: requested`);
      return;
    }
    if (!cur.can_approve) throw new HttpError(403, 'Only a manager above the quote\'s author can decide');
    if (cur.approval_state !== 'pending') throw new HttpError(409, 'This quote is not waiting for an approval');
    if (b.action === 'reject' && !b.note) throw new HttpError(400, 'Write why the quote is rejected');
    await q(
      `UPDATE quotes SET approval = $2, approval_by = $3, approval_at = now(), approval_note = $4, approved_total = $5, approved_discount = $6 WHERE id = $1`,
      [id, b.action === 'approve' ? 'approved' : 'rejected', req.user.id, b.note || null,
        b.action === 'approve' ? cur.total : null, b.action === 'approve' ? topDiscount(cur.items, cur.discount_pct) : null]);
    if (cur.created_by) await notify(q, req.user.tenant_id, cur.created_by, b.action === 'approve' ? 'approval_approved' : 'approval_rejected', label, { leadId: cur.lead_id });
    await log(`${cur.ref || `#${cur.seq}`}: ${b.action === 'approve' ? 'approved' : 'rejected'}${b.note ? ` · ${b.note}` : ''}`);
  });
  res.json({ id });
});

// ---- Products ----
const BILLING = z.enum(['recurring', 'one_time']);
// Arabic (or the company's main language) is the primary text; the English fields are optional translations.
const productSchema = z.object({
  name: z.string().trim().min(1).max(200), name_en: text(200), sku: text(60), description: text(1000), description_en: text(1000),
  unit_price: z.coerce.number().min(0).max(1e11).default(0), is_active: z.boolean().default(true), billing: BILLING.default('recurring'),
  features: z.array(z.object({
    name: z.string().trim().max(200).default(''), name_en: z.string().trim().max(200).default(''),
    description: z.string().trim().max(1000).default(''), description_en: z.string().trim().max(1000).default(''),
  }).refine((f) => f.name || f.name_en, 'A feature needs a name')).max(60).default([]),
});
const PRODUCT_COLS = 'id, name, name_en, sku, description, description_en, unit_price::float AS unit_price, is_active, billing, features';

router.get('/products', async (req, res) => {
  const f = z.object({ q: z.string().trim().max(80).optional(), active: z.enum(['1']).optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT ${PRODUCT_COLS} FROM products
      WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR name_en ILIKE '%' || $1 || '%' OR sku ILIKE '%' || $1 || '%') AND ($2::boolean IS NOT TRUE OR is_active)
      ORDER BY name LIMIT 1000`, [f.q || null, f.active === '1']));
  res.json(rows);
});

const saveProduct = async (req, id) => {
  const b = productSchema.parse(req.body);
  const vals = [b.name, b.sku || null, b.description || null, b.unit_price, b.is_active, b.name_en || null, b.description_en || null, b.billing, JSON.stringify(b.features)];
  const { rows } = await req.db((q) => (id
    ? q('UPDATE products SET name = $1, sku = $2, description = $3, unit_price = $4, is_active = $5, name_en = $6, description_en = $7, billing = $8, features = $9 WHERE id = $10 RETURNING id', [...vals, id])
    : q('INSERT INTO products (name, sku, description, unit_price, is_active, name_en, description_en, billing, features, tenant_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id', [...vals, req.user.tenant_id])));
  if (!rows[0]) throw notFound();
  return rows[0];
};
router.post('/products', requirePermission('products.manage'), async (req, res) => res.status(201).json(await saveProduct(req, null)));
router.patch('/products/:id', requirePermission('products.manage'), async (req, res) => res.json(await saveProduct(req, uuid.parse(req.params.id))));
router.delete('/products/:id', requirePermission('products.manage'), async (req, res) => {
  const r = await req.db((q) => q('DELETE FROM products WHERE id = $1', [uuid.parse(req.params.id)]));
  if (!r.rowCount) throw notFound();
  res.status(204).end();
});

// ---- Quotes ----
const quoteSchema = z.object({
  status: z.enum(['draft', 'sent', 'accepted', 'rejected']).default('draft'), lang: z.enum(['ar', 'en']).optional(),
  issue_date: day.optional(), valid_until: day.nullish(),
  currency: z.string().trim().min(1).max(8).optional(),
  discount_pct: z.coerce.number().min(0).max(100).default(0),
  discount_amount: z.coerce.number().min(0).max(1e11).nullish(), // a fixed amount off the whole quote, instead of a percentage
  tax_rate: z.coerce.number().min(0).max(100).optional(),
  notes: text(2000),
  items: z.array(z.object({
    product_id: uuid.nullish(), description: z.string().trim().min(1).max(2000),
    quantity: z.coerce.number().positive().max(1e9), unit_price: z.coerce.number().min(0).max(1e11),
    discount_pct: z.coerce.number().min(0).max(100).default(0), discount_amount: z.coerce.number().min(0).max(1e11).nullish(),
    billing: BILLING.default('recurring'), unit: text(40), // one-time fee or yearly subscription; the unit is free text (user, branch, month...)
  })).min(1).max(200),
});

// All money maths happens here, in whole cents, so the stored totals never depend on the browser.
const pct2 = (part, whole) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 10000) / 100) : 0);
// Lines fall into two groups, one-time fees and the yearly subscription. Discount and tax are worked out per group so
// each group's column adds up on its own; the quote total is the first year (both groups), renewal is the subscription alone.
// A discount is a percentage or a fixed amount, on a line or on the whole quote. A fixed amount on the whole quote is
// shared between the two groups in proportion to what each adds up to. Each fixed amount is also reported as the
// percentage it works out to (`line_pcts`, `discount_pct`), which is what gets stored beside it.
export function computeTotals(items, discountPct, taxRate, discountAmount = null) {
  const gross = items.map((it) => Math.round(it.unit_price * it.quantity * 100));
  const off = items.map((it, i) => (it.discount_amount != null ? Math.min(Math.round(it.discount_amount * 100), gross[i]) : Math.round(gross[i] * (it.discount_pct || 0) / 100)));
  const lines = gross.map((c, i) => c - off[i]);
  const sub = (billing) => lines.reduce((a, c, i) => a + ((items[i].billing || 'recurring') === billing ? c : 0), 0);
  const subs = { one_time: sub('one_time'), recurring: sub('recurring') };
  const all = subs.one_time + subs.recurring;
  const fixed = discountAmount != null ? Math.min(Math.round(discountAmount * 100), all) : null;
  const share = { one_time: fixed == null || !all ? 0 : Math.round(fixed * subs.one_time / all) };
  share.recurring = fixed == null ? 0 : fixed - share.one_time;
  const group = (billing) => {
    const subtotal = subs[billing];
    const discount = fixed != null ? share[billing] : Math.round(subtotal * discountPct / 100);
    const tax = Math.round((subtotal - discount) * taxRate / 100);
    return { subtotal, discount, tax, total: subtotal - discount + tax };
  };
  const g = { one_time: group('one_time'), recurring: group('recurring') };
  const sum = (k) => (g.one_time[k] + g.recurring[k]) / 100;
  const money = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / 100]));
  return { lines: lines.map((c) => c / 100), subtotal: sum('subtotal'), discount_total: sum('discount'), tax_total: sum('tax'), total: sum('total'),
    line_pcts: items.map((it, i) => (it.discount_amount != null ? pct2(off[i], gross[i]) : it.discount_pct || 0)),
    discount_pct: fixed != null ? pct2(fixed, all) : discountPct,
    groups: { one_time: money(g.one_time), recurring: money(g.recurring) } };
}
// Settles a quote's numbers in one place: the totals, and every fixed discount's percentage written back onto the
// body, so what is stored and what the approval rule looks at are the same figures.
const settle = (b, taxRate) => {
  const t = computeTotals(b.items, b.discount_pct, taxRate, b.discount_amount ?? null);
  b.items.forEach((it, i) => { it.discount_pct = t.line_pcts[i]; });
  b.discount_pct = t.discount_pct;
  return t;
};

const QUOTE_COLS = `qt.id, qt.lead_id, qt.seq, qt.ref, qt.status, to_char(qt.issue_date, 'YYYY-MM-DD') AS issue_date, to_char(qt.valid_until, 'YYYY-MM-DD') AS valid_until,
  qt.currency, qt.lang, qt.discount_pct::float AS discount_pct, qt.discount_amount::float AS discount_amount, qt.tax_rate::float AS tax_rate, qt.notes,
  qt.subtotal::float AS subtotal, qt.discount_total::float AS discount_total, qt.tax_total::float AS tax_total, qt.total::float AS total, qt.created_at,
  c.name AS contact_name, c.phone AS contact_phone, c.email AS contact_email, co.name AS company_name, l.name AS lead_title, u.name AS created_by_name, u.code AS created_by_code, qt.created_by,
  qt.approval, qt.approval_note, qt.approval_at, qt.approval_requested_at, qt.approved_total::float AS approved_total, qt.approved_discount::float AS approved_discount,
  (SELECT au.name FROM users au WHERE au.id = qt.approval_by) AS approval_by_name`;
const QUOTE_FROM = `quotes qt JOIN leads l ON l.id = qt.lead_id JOIN contacts c ON c.id = l.contact_id
  LEFT JOIN companies co ON co.id = c.company_id LEFT JOIN users u ON u.id = qt.created_by`;
// A quote is visible exactly when its deal is.
const VISIBLE = `($1::uuid[] IS NULL OR l.owner_id = ANY($1))`;

router.get('/quotes', async (req, res) => {
  const f = z.object({ lead_id: uuid.optional(), status: z.enum(['draft', 'sent', 'accepted', 'rejected']).optional(), q: z.string().trim().max(80).optional() }).parse(req.query);
  const { rows } = await req.db((q) => q(
    `SELECT ${QUOTE_COLS} FROM ${QUOTE_FROM}
      WHERE ${VISIBLE} AND ($2::uuid IS NULL OR qt.lead_id = $2) AND ($3::text IS NULL OR qt.status = $3)
        AND ($4::text IS NULL OR c.name ILIKE '%' || $4 || '%' OR co.name ILIKE '%' || $4 || '%')
      ORDER BY qt.seq DESC LIMIT 500`, [scope(req), f.lead_id || null, f.status || null, f.q || null]));
  res.json(rows);
});

// The features of each product on the quote, in line order, each product once.
const liveFeatures = async (q, quoteId) => (await q(
  `SELECT p.id AS product_id, p.name, p.name_en, p.features FROM products p
     JOIN (SELECT product_id, min(position) AS pos FROM quote_items WHERE quote_id = $1 AND product_id IS NOT NULL GROUP BY product_id) i ON i.product_id = p.id
    WHERE jsonb_array_length(p.features) > 0 ORDER BY i.pos`, [quoteId])).rows;
const freeze = async (q, quoteId, status) => {
  if (status === 'draft') return q('UPDATE quotes SET snapshot = NULL WHERE id = $1', [quoteId]);
  return q('UPDATE quotes SET snapshot = $2 WHERE id = $1 AND snapshot IS NULL', [quoteId, JSON.stringify({ product_features: await liveFeatures(q, quoteId) })]);
};

const loadQuote = async (q, req, id) => {
  const quote = (await q(`SELECT ${QUOTE_COLS} FROM ${QUOTE_FROM} WHERE qt.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
  if (!quote) throw notFound();
  quote.items = (await q(
    `SELECT id, product_id, description, quantity::float AS quantity, unit_price::float AS unit_price, discount_pct::float AS discount_pct, discount_amount::float AS discount_amount, line_total::float AS line_total, billing, unit
       FROM quote_items WHERE quote_id = $1 ORDER BY position`, [id])).rows;
  // A draft shows the products' features as they are now; once sent, the quote keeps the ones it went out with.
  const frozen = (await q('SELECT snapshot FROM quotes WHERE id = $1', [id])).rows[0].snapshot;
  quote.product_features = frozen?.product_features || await liveFeatures(q, id);
  // Approval: where it stands, who is asked, and whether the person looking is one of the managers who may decide.
  const chain = await managersOf(q, quote.created_by);
  quote.approval_state = approvalState(await getRule(q), quote, quote.total, topDiscount(quote.items, quote.discount_pct), chain.length > 0);
  quote.approver_name = chain.find((m) => m.is_active)?.name || null;
  quote.can_approve = decides(req, chain);
  return quote;
};
// Sending or accepting a quote that still needs a manager's approval is refused - unless the person saving is the
// one who would be asked: a manager above the author, or the account's administrator. Their sending it is their
// approval, and it is recorded as such. Returns true when that happened.
const guardApproval = async (q, req, quote, status, total, discount) => {
  if (!['sent', 'accepted'].includes(status)) return false;
  const chain = await managersOf(q, quote.created_by);
  const state = approvalState(await getRule(q), quote, total, discount, chain.length > 0);
  if (state === 'not_needed' || state === 'approved') return false;
  if (decides(req, chain)) return true;
  throw new HttpError(409, 'This quote needs a manager\'s approval before it is sent');
};
const approveBySender = (q, req, id, total, discount) => q(
  `UPDATE quotes SET approval = 'approved', approval_by = $2, approval_at = now(), approval_note = NULL, approved_total = $3, approved_discount = $4 WHERE id = $1`, [id, req.user.id, total, discount]);

router.get('/quotes/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db((q) => loadQuote(q, req, id)));
});

const writeItems = async (q, req, quoteId, items, lines) => {
  await q('DELETE FROM quote_items WHERE quote_id = $1', [quoteId]);
  for (const [i, it] of items.entries()) {
    await q(
      `INSERT INTO quote_items (tenant_id, quote_id, product_id, description, quantity, unit_price, discount_pct, line_total, position, billing, unit, discount_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [req.user.tenant_id, quoteId, it.product_id || null, it.description, it.quantity, it.unit_price, it.discount_pct, lines[i], i, it.billing, it.unit || null, it.discount_amount ?? null]);
  }
};

// When a quote is accepted, the deal's value follows the quote's total.
const onAccepted = async (q, req, leadId, seq, total) => {
  await q('UPDATE leads SET value = $2, updated_at = now() WHERE id = $1', [leadId, total]);
  await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'quote_accepted',$4)", [req.user.tenant_id, leadId, req.user.id, `#${seq}`]);
};

router.post('/quotes', requirePermission('leads.edit'), async (req, res) => {
  const b = quoteSchema.extend({ lead_id: uuid }).parse(req.body);
  try {
    const out = await req.db(async (q) => {
      const lead = (await q(`SELECT l.id FROM leads l WHERE l.id = $2 AND ${VISIBLE}`, [scope(req), b.lead_id])).rows[0];
      if (!lead) throw notFound();
      const company = await getCompany(q);
      const taxRate = b.tax_rate ?? Number(company.tax_rate) ?? 0;
      const t = settle(b, taxRate);
      const selfApproved = await guardApproval(q, req, { created_by: req.user.id, approval: null }, b.status, t.total, topDiscount(b.items, b.discount_pct));
      // One number at a time per company, so two people saving together cannot get the same quote number.
      await q('SELECT pg_advisory_xact_lock(hashtext($1))', [`quote-seq-${req.user.tenant_id}`]);
      const quote = (await q(
        `INSERT INTO quotes (tenant_id, lead_id, seq, status, issue_date, valid_until, currency, discount_pct, tax_rate, notes, subtotal, discount_total, tax_total, total, created_by, lang, discount_amount)
         VALUES ($1,$2,(SELECT COALESCE(max(seq), 0) + 1 FROM quotes),$3,COALESCE($4::date, CURRENT_DATE),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id, seq`,
        [req.user.tenant_id, b.lead_id, b.status, b.issue_date || null, b.valid_until || null, b.currency || company.currency, b.discount_pct, taxRate,
          b.notes ?? ((b.lang === 'en' && company.quote_terms_en) || company.quote_terms || null), t.subtotal, t.discount_total, t.tax_total, t.total, req.user.id, b.lang || 'ar', b.discount_amount ?? null])).rows[0];
      // The number is fixed now: later changes to the numbering, or to the person's code, leave issued quotes alone.
      const me = (await q("SELECT u.code, to_char(COALESCE($2::date, CURRENT_DATE), 'YYYY') AS year FROM users u WHERE u.id = $1", [req.user.id, b.issue_date || null])).rows[0];
      quote.ref = quoteRef((await getTemplate(q)).opts, quote.seq, me?.code, me?.year);
      if (quote.ref) await q('UPDATE quotes SET ref = $2 WHERE id = $1', [quote.id, quote.ref]);
      await writeItems(q, req, quote.id, b.items, t.lines);
      if (selfApproved) await approveBySender(q, req, quote.id, t.total, topDiscount(b.items, b.discount_pct));
      await freeze(q, quote.id, b.status);
      await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'quote_created',$4)", [req.user.tenant_id, b.lead_id, req.user.id, quote.ref || `#${quote.seq}`]);
      if (b.status === 'accepted') await onAccepted(q, req, b.lead_id, quote.seq, t.total);
      return quote;
    });
    res.status(201).json(out);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown product');
    throw err;
  }
});

router.patch('/quotes/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = quoteSchema.parse(req.body);
  try {
    await req.db(async (q) => {
      const cur = await loadQuote(q, req, id);
      const taxRate = b.tax_rate ?? cur.tax_rate;
      const t = settle(b, taxRate);
      const disc = topDiscount(b.items, b.discount_pct);
      const selfApproved = await guardApproval(q, req, cur, b.status, t.total, disc);
      // An approval covers the numbers it was given for: a new total or discount puts the quote back to "ask again".
      if (cur.approval === 'approved' && (Number(cur.approved_total) !== t.total || Number(cur.approved_discount) !== disc)) {
        await q('UPDATE quotes SET approval = NULL, approval_by = NULL, approval_at = NULL, approval_note = NULL, approved_total = NULL, approved_discount = NULL WHERE id = $1', [id]);
      }
      await q(
        `UPDATE quotes SET status = $2, issue_date = COALESCE($3::date, issue_date), valid_until = $4, currency = COALESCE($5, currency),
                discount_pct = $6, tax_rate = $7, notes = $8, subtotal = $9, discount_total = $10, tax_total = $11, total = $12, lang = COALESCE($13, lang), discount_amount = $14, updated_at = now()
          WHERE id = $1`,
        [id, b.status, b.issue_date || null, b.valid_until || null, b.currency || null, b.discount_pct, taxRate, b.notes || null,
          t.subtotal, t.discount_total, t.tax_total, t.total, b.lang || null, b.discount_amount ?? null]);
      await writeItems(q, req, id, b.items, t.lines);
      if (selfApproved) {
        await approveBySender(q, req, id, t.total, disc);
        await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'quote_approval',$4)", [req.user.tenant_id, cur.lead_id, req.user.id, `${cur.ref || `#${cur.seq}`}: approved`]);
      }
      await freeze(q, id, b.status);
      if (b.status === 'accepted' && cur.status !== 'accepted') await onAccepted(q, req, cur.lead_id, cur.seq, t.total);
    });
    res.json({ id });
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown product');
    throw err;
  }
});

router.delete('/quotes/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  await req.db(async (q) => { await loadQuote(q, req, id); await q('DELETE FROM quotes WHERE id = $1', [id]); });
  res.status(204).end();
});

export default router;
