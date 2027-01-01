import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { fillDues } from '../lib/contracts.js';
import { VISIBLE } from './customers.js';
import { getCompany } from './quotes.js';
import { managersOf, decidesFor } from '../lib/approvals.js';
import { notify } from '../lib/contacts.js';

const router = Router();
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish();
const money = z.number().min(0).max(1e12);
const scope = (req) => req.scopeIds;
const d = (col) => `to_char(${col}, 'YYYY-MM-DD')`;

const fields = {
  title: z.string().trim().min(1).max(160),
  lead_id: uuid.nullish(),
  value: money.optional(),
  start_date: day, end_date: day, warranty_until: day,
  status: z.enum(['active', 'ended', 'cancelled']).optional(),
  billing_cycle: z.enum(['none', 'once', 'monthly', 'quarterly', 'semiannual', 'yearly', 'custom']).optional(),
  billing_amount: money.nullish(),
  first_due: day,
  notes: z.string().trim().max(2000).nullish(),
  // For the printed contract: when and where it is signed, and the quote it refers to.
  sign_date: day, sign_place: z.string().trim().max(120).nullish(), quote_id: uuid.nullish(),
};
const STAGES = ['draft', 'sent', 'signed'];
// Instalments set by hand (billing_cycle 'custom'): the whole list is sent; rows with an id are existing ones.
const schedule = z.array(z.object({
  id: uuid.optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: money.positive(), note: z.string().trim().max(200).nullish(),
})).max(120).optional();
// Makes the unpaid instalments match the list: listed ones are updated or added, the rest removed. Paid ones never change.
async function syncSchedule(q, tenantId, contractId, rows) {
  const keep = rows.filter((r) => r.id).map((r) => r.id);
  await q('DELETE FROM contract_dues WHERE contract_id = $1 AND manual AND NOT voided AND paid_at IS NULL AND NOT (id = ANY($2::uuid[]))', [contractId, keep]);
  for (const r of rows) {
    if (r.id) {
      await q(`UPDATE contract_dues SET reminded_at = CASE WHEN due_date = $3::date THEN reminded_at END, due_date = $3, amount = $4, note = $5
                WHERE id = $1 AND contract_id = $2 AND manual AND paid_at IS NULL`, [r.id, contractId, r.due_date, r.amount, r.note || null]);
    } else {
      await q('INSERT INTO contract_dues (tenant_id, contract_id, due_date, amount, note, manual) VALUES ($1,$2,$3,$4,$5,true)', [tenantId, contractId, r.due_date, r.amount, r.note || null]);
    }
  }
}
const C_COLS = `c.id, c.customer_id, c.lead_id, c.title, c.value::float AS value, ${d('c.start_date')} AS start_date, ${d('c.end_date')} AS end_date,
  ${d('c.warranty_until')} AS warranty_until, c.status, c.billing_cycle, c.billing_amount::float AS billing_amount, ${d('c.first_due')} AS first_due, c.notes, c.created_at,
  ${d('c.sign_date')} AS sign_date, c.sign_place, c.quote_id, c.created_by, c.stage, c.signed_at,
  c.approval, c.approval_note, c.approval_at, c.approved_value::float AS approved_value, (SELECT au.name FROM users au WHERE au.id = c.approval_by) AS approval_by_name,
  CASE WHEN c.warranty_until IS NULL THEN 'none' WHEN c.warranty_until >= CURRENT_DATE THEN 'active' ELSE 'expired' END AS warranty`;
const D_COLS = `d.id, d.contract_id, ${d('d.due_date')} AS due_date, d.amount::float AS amount, d.note, d.manual, d.voided, ${d('d.paid_at')} AS paid_at, d.paid_note,
  d.paid_method, d.receipt_file_id, (SELECT rf.name FROM customer_files rf WHERE rf.id = d.receipt_file_id) AS receipt_name,
  CASE WHEN d.voided THEN 'void' WHEN d.paid_at IS NOT NULL THEN 'paid' WHEN d.due_date < CURRENT_DATE THEN 'overdue' WHEN d.due_date = CURRENT_DATE THEN 'today' ELSE 'upcoming' END AS state`;

// A contract (or a due) the person may see: its customer must be visible to them.
const seenCustomer = async (q, req, id) => { if (!(await q(`SELECT 1 FROM customers cu WHERE cu.id = $2 AND ${VISIBLE}`, [scope(req), id])).rowCount) throw notFound(); };
const contractOf = async (q, req, id) => {
  const c = (await q(`SELECT c.id, c.title, c.customer_id, c.status, c.billing_cycle, c.billing_amount::float AS billing_amount, ${d('c.first_due')} AS first_due
                        FROM contracts c JOIN customers cu ON cu.id = c.customer_id WHERE c.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
  if (!c) throw notFound();
  return c;
};
const check = (b) => {
  if (b.start_date && b.end_date && b.end_date < b.start_date) throw new HttpError(400, 'The end date is before the start date');
  if (b.billing_cycle && !['none', 'custom'].includes(b.billing_cycle) && (!(b.billing_amount > 0) || !b.first_due)) throw new HttpError(400, 'Billing needs an amount and a first due date');
};

// ---- Approval ----
// The company's rule for contracts: never, always, or past a value. Kept beside the quotes' rule.
const CONTRACT_RULE = { mode: 'off', total_over: null };
const getContractRule = async (q) => ({ ...CONTRACT_RULE, ...((await q("SELECT value FROM tenant_settings WHERE key = 'approvals'")).rows[0]?.value?.contracts || {}) });
// Where each contract stands ('not_needed', 'needed', 'pending', 'approved', 'rejected') and whether this person decides.
// Someone with nobody above them needs no approval; an approval given at another value no longer counts.
const withApproval = async (q, req, contracts) => {
  const rule = await getContractRule(q);
  const chains = new Map();
  for (const c of contracts) {
    if (!chains.has(c.created_by)) chains.set(c.created_by, await managersOf(q, c.created_by));
    const chain = chains.get(c.created_by);
    const needed = chain.length > 0 && c.status === 'active' && (rule.mode === 'always' || (rule.mode === 'rules' && rule.total_over != null && c.value > rule.total_over));
    c.approval_state = !needed ? 'not_needed'
      : c.approval === 'approved' ? (Number(c.approved_value) === Number(c.value) ? 'approved' : 'needed')
        : c.approval || 'needed';
    c.can_approve = Boolean(req.user.is_system) || chain.some((m) => m.id === req.user.id); // a manager above its author, or the account's administrator
  }
  return contracts;
};

router.get('/customers/:id/contracts', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    await seenCustomer(q, req, id);
    const contracts = (await q(`SELECT ${C_COLS}, l.name AS lead_title FROM contracts c LEFT JOIN leads l ON l.id = c.lead_id WHERE c.customer_id = $1 ORDER BY (c.status = 'active') DESC, c.created_at DESC`, [id])).rows;
    for (const c of contracts) if (c.status === 'active' && c.billing_cycle !== 'none') await fillDues(q, c.id);
    const dues = (await q(`SELECT ${D_COLS} FROM contract_dues d JOIN contracts c ON c.id = d.contract_id WHERE c.customer_id = $1 ORDER BY d.due_date`, [id])).rows;
    await withApproval(q, req, contracts);
    return contracts.map((c) => ({ ...c, dues: dues.filter((x) => x.contract_id === c.id) }));
  }));
});

router.post('/customers/:id/contracts', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  // A new contract is a draft unless it is said to be signed already (one that was signed on paper before it was entered).
  const { schedule: rows, stage = 'draft', ...b } = z.object({ ...fields, schedule, stage: z.enum(STAGES).optional() }).parse(req.body);
  check(b);
  const row = await req.db(async (q) => {
    await seenCustomer(q, req, id);
    const made = (await q(
      `INSERT INTO contracts (tenant_id, customer_id, lead_id, title, value, start_date, end_date, warranty_until, status, billing_cycle, billing_amount, first_due, notes, created_by, sign_date, sign_place, quote_id, stage, signed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, CASE WHEN $18 = 'signed' THEN now() END) RETURNING id`,
      [req.user.tenant_id, id, b.lead_id || null, b.title, b.value ?? 0, b.start_date || null, b.end_date || null, b.warranty_until || null, b.status || 'active',
        b.billing_cycle || 'none', b.billing_amount ?? null, b.first_due || null, b.notes || null, req.user.id, b.sign_date || null, b.sign_place || null, b.quote_id || null, stage])).rows[0];
    if (stage === 'signed') await q('UPDATE customers SET is_prospect = false WHERE id = $1 AND is_prospect', [id]);
    await fillDues(q, made.id);
    if (b.billing_cycle === 'custom' && rows) await syncSchedule(q, req.user.tenant_id, made.id, rows.map(({ id: _old, ...r }) => r));
    return made;
  }).catch((err) => { if (err.code === '23503') throw new HttpError(400, 'Unknown deal or quote'); throw err; });
  res.status(201).json(row);
});

router.patch('/contracts/:id', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { schedule: rows, ...b } = z.object(fields).partial().extend({ schedule }).parse(req.body);
  await req.db(async (q) => {
    const cur = await contractOf(q, req, id);
    const next = { ...cur, ...b };
    check({ ...b, billing_cycle: next.billing_cycle, billing_amount: next.billing_amount, first_due: next.first_due });
    const sets = []; const vals = [id];
    for (const k of Object.keys(fields)) if (b[k] !== undefined) { vals.push(b[k] === '' ? null : b[k]); sets.push(`${k} = $${vals.length}`); }
    if (b.warranty_until !== undefined) sets.push('warranty_reminded_at = NULL');
    if (b.end_date !== undefined) sets.push('end_reminded_at = NULL');
    if (!sets.length && !rows) throw new HttpError(400, 'Nothing to update');
    if (sets.length) await q(`UPDATE contracts SET ${sets.join(', ')} WHERE id = $1`, vals);
    // New billing terms, or a contract that stopped: what is not paid yet is rebuilt (or dropped), what was paid stays.
    const billingChanged = ['billing_cycle', 'billing_amount', 'first_due', 'end_date'].some((k) => b[k] !== undefined && b[k] !== cur[k]);
    const stopped = next.status !== 'active';
    if (billingChanged || stopped) {
      await q(`DELETE FROM contract_dues WHERE contract_id = $1 AND paid_at IS NULL AND NOT manual AND NOT voided ${stopped && !billingChanged ? 'AND due_date > CURRENT_DATE' : ''}`, [id]);
    }
    // Leaving hand-set instalments for a cycle: the unpaid hand-set ones would double up with the cycle's.
    if (cur.billing_cycle === 'custom' && next.billing_cycle !== 'custom') await q('DELETE FROM contract_dues WHERE contract_id = $1 AND manual AND paid_at IS NULL', [id]);
    if (!stopped) await fillDues(q, id);
    if (next.billing_cycle === 'custom' && rows) await syncSchedule(q, req.user.tenant_id, id, rows);
  }).catch((err) => { if (err.code === '23503') throw new HttpError(400, 'Unknown deal'); throw err; });
  res.json({ id });
});

// ---- The contract as a document ----
// The company's own wording: a title, an opening paragraph and numbered clauses, in one language. Plain text with
// {placeholders} that are filled from the contract, the customer and the company when it is printed.
const clause = z.object({ title: z.string().trim().max(160).default(''), text: z.string().trim().max(8000).default('') });
const templateSchema = z.object({
  lang: z.enum(['ar', 'en']).default('ar'),
  title: z.string().trim().max(200).default(''), subtitle: z.string().trim().max(200).default(''),
  place: z.string().trim().max(120).default(''),
  intro: z.string().trim().max(6000).default(''),
  clauses: z.array(clause).max(60).default([]),
  bank: z.string().trim().max(1500).default(''),
  // How it looks: the logo above the title, the contact line at the foot of every page, a rule between clauses.
  logo: z.boolean().default(true), footer: z.boolean().default(true), divider: z.boolean().default(false),
});
const getContractTemplate = async (q) => (await q("SELECT value FROM tenant_settings WHERE key = 'contract_template'")).rows[0]?.value || null;

// Null until the company saves its own; the screen then starts from the built-in wording.
router.get('/settings/contract-template', async (req, res) => res.json(await req.db(getContractTemplate)));

router.put('/settings/contract-template', requirePermission('settings.manage'), async (req, res) => {
  const b = templateSchema.parse(req.body);
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'contract_template', $2)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [req.user.tenant_id, JSON.stringify(b)]));
  res.json(b);
});

// Everything the printed contract is filled from, in one answer.
router.get('/contracts/:id/doc', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    await contractOf(q, req, id);
    const contract = (await q(`SELECT ${C_COLS} FROM contracts c WHERE c.id = $1`, [id])).rows[0];
    const dues = (await q(`SELECT ${D_COLS} FROM contract_dues d WHERE d.contract_id = $1 AND NOT d.voided ORDER BY d.due_date`, [id])).rows;
    const customer = (await q(
      `SELECT cu.kind, COALESCE(co.name, pc.name) AS name, cu.cr_number, cu.tax_number, cu.signatory, COALESCE(NULLIF(cu.legal_address, ''), co.address) AS address,
              cu.liaison_name, cu.liaison_phone, cu.liaison_email
         FROM customers cu LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id WHERE cu.id = $1`, [contract.customer_id])).rows[0];
    // Who to talk to at the customer: the person on the contract's deal, else the first person on the account.
    const contact = (await q(
      `SELECT c.name, c.phone, c.email FROM contacts c JOIN customers cu ON cu.id = $1
        WHERE c.id = cu.contact_id OR c.company_id = cu.company_id
        ORDER BY (c.id = (SELECT l.contact_id FROM leads l WHERE l.id = $2)) DESC, c.created_at LIMIT 1`, [contract.customer_id, contract.lead_id])).rows[0] || null;
    // What the account says wins; the person on the deal only fills what was left empty.
    const liaison = customer.liaison_name || customer.liaison_phone || customer.liaison_email
      ? { name: customer.liaison_name, phone: customer.liaison_phone, email: customer.liaison_email } : contact;
    const quote = contract.quote_id ? (await q(
      `SELECT qt.id, qt.seq, qt.ref, ${d('qt.issue_date')} AS issue_date, qt.total::float AS total, qt.currency FROM quotes qt WHERE qt.id = $1`, [contract.quote_id])).rows[0] || null : null;
    if (quote) quote.items = (await q('SELECT description, quantity::float AS quantity FROM quote_items WHERE quote_id = $1 ORDER BY position', [quote.id])).rows;
    await withApproval(q, req, [contract]);
    const company = await getCompany(q);
    const branding = (await q("SELECT value FROM tenant_settings WHERE key = 'quote_template'")).rows[0]?.value || {};
    return {
      contract, dues, customer: { ...customer, contact: liaison }, quote, template: await getContractTemplate(q),
      company: { ...company, name: company.name || req.user.tenant_name },
      look: { logo: branding.logo || null, accent: branding.accent || null, opts: branding.opts || null },
    };
  }));
});

router.get('/settings/contract-approvals', async (req, res) => res.json(await req.db(getContractRule)));
router.put('/settings/contract-approvals', requirePermission('settings.manage'), async (req, res) => {
  const b = z.object({ mode: z.enum(['off', 'always', 'rules']), total_over: z.number().min(0).max(1e12).nullable().default(null) }).parse(req.body);
  if (b.mode === 'rules' && b.total_over == null) throw new HttpError(400, 'Set the value for the rule');
  await req.db((q) => q(
    `INSERT INTO tenant_settings (tenant_id, key, value) VALUES ($1, 'approvals', jsonb_build_object('contracts', $2::jsonb))
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = tenant_settings.value || jsonb_build_object('contracts', $2::jsonb), updated_at = now()`, [req.user.tenant_id, JSON.stringify(b)]));
  res.json(b);
});

// Every contract this person may see, across customers and deals still open: the contracts screen.
router.get('/contracts', async (req, res) => {
  const f = z.object({ stage: z.enum(STAGES).optional(), q: z.string().trim().max(100).optional() }).parse(req.query);
  res.json(await req.db(async (q) => {
    const rows = (await q(
      `SELECT ${C_COLS}, COALESCE(co.name, pc.name) AS customer_name, cu.is_prospect, u.name AS created_by_name,
              (SELECT count(*)::int FROM contract_dues dd WHERE dd.contract_id = c.id AND NOT dd.voided AND dd.paid_at IS NULL AND dd.due_date <= CURRENT_DATE) AS overdue
         FROM contracts c JOIN customers cu ON cu.id = c.customer_id
         LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id LEFT JOIN users u ON u.id = c.created_by
        WHERE ${VISIBLE} AND ($2::text IS NULL OR c.stage = $2)
          AND ($3::text IS NULL OR c.title ILIKE '%' || $3 || '%' OR COALESCE(co.name, pc.name) ILIKE '%' || $3 || '%')
        ORDER BY c.created_at DESC LIMIT 500`, [scope(req), f.stage || null, f.q || null])).rows;
    await withApproval(q, req, rows);
    const counts = (await q(
      `SELECT c.stage, count(*)::int AS n FROM contracts c JOIN customers cu ON cu.id = c.customer_id WHERE ${VISIBLE} GROUP BY c.stage`, [scope(req)])).rows;
    return { contracts: rows.map((c) => ({ ...c, overdue: c.stage === 'signed' ? c.overdue : 0 })), counts: Object.fromEntries(counts.map((r) => [r.stage, r.n])) };
  }));
});

// Contracts waiting for this person's decision: pending ones written by anyone below them.
router.get('/contract-approvals', async (req, res) => {
  const { rows } = await req.db((q) => q(
    `SELECT c.id, c.title, c.value::float AS value, c.customer_id, c.approval_requested_at, COALESCE(co.name, pc.name) AS customer_name, u.name AS created_by_name
       FROM contracts c JOIN customers cu ON cu.id = c.customer_id LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id
       LEFT JOIN users u ON u.id = c.created_by
      WHERE c.approval = 'pending' AND c.status = 'active' AND c.created_by IN ${decidesFor('$1')} ORDER BY c.approval_requested_at`, [req.user.id]));
  res.json(rows);
});

// request (by whoever works on the contract) · approve / reject (by a manager above whoever made it)
router.post('/contracts/:id/approval', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ action: z.enum(['request', 'approve', 'reject']), note: z.string().trim().max(300).nullish() }).parse(req.body);
  await req.db(async (q) => {
    const row = (await q(
      `SELECT ${C_COLS}, COALESCE(co.name, pc.name) AS customer_name FROM contracts c JOIN customers cu ON cu.id = c.customer_id
         LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id WHERE c.id = $1`, [id])).rows[0];
    if (!row) throw notFound();
    const [cur] = await withApproval(q, req, [row]);
    // A manager decides on what their people made even where they do not otherwise see the account.
    if (!cur.can_approve) await contractOf(q, req, id);
    const label = `${cur.title} · ${cur.customer_name} · ${Number(cur.value).toLocaleString('en')}`;
    const log = (text) => (cur.lead_id ? q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'contract_approval',$4)", [req.user.tenant_id, cur.lead_id, req.user.id, text]) : null);
    if (b.action === 'request') {
      if (!req.can('leads.edit')) throw new HttpError(403, 'Forbidden');
      if (!['needed', 'rejected'].includes(cur.approval_state)) throw new HttpError(409, 'This contract does not need an approval now');
      await q("UPDATE contracts SET approval = 'pending', approval_requested_at = now(), approval_by = NULL, approval_at = NULL, approval_note = NULL, approved_value = NULL WHERE id = $1", [id]);
      const to = (await managersOf(q, cur.created_by)).find((m) => m.is_active);
      if (to) await notify(q, req.user.tenant_id, to.id, 'contract_approval_request', label, { leadId: cur.lead_id });
      await log(`${cur.title}: requested`);
      return;
    }
    if (!cur.can_approve) throw new HttpError(403, 'Only a manager above whoever made the contract can decide');
    if (cur.approval_state !== 'pending') throw new HttpError(409, 'This contract is not waiting for an approval');
    if (b.action === 'reject' && !b.note) throw new HttpError(400, 'Write why the contract is rejected');
    await q('UPDATE contracts SET approval = $2, approval_by = $3, approval_at = now(), approval_note = $4, approved_value = $5 WHERE id = $1',
      [id, b.action === 'approve' ? 'approved' : 'rejected', req.user.id, b.note || null, b.action === 'approve' ? cur.value : null]);
    if (cur.created_by) await notify(q, req.user.tenant_id, cur.created_by, b.action === 'approve' ? 'contract_approved' : 'contract_rejected', label, { leadId: cur.lead_id });
    await log(`${cur.title}: ${b.action === 'approve' ? 'approved' : 'rejected'}${b.note ? ` · ${b.note}` : ''}`);
  });
  res.json({ id });
});

// The quotes of a customer's deals, to pick the one a contract refers to.
router.get('/customers/:id/quotes', async (req, res) => {
  const id = uuid.parse(req.params.id);
  res.json(await req.db(async (q) => {
    await seenCustomer(q, req, id);
    return (await q(
      `SELECT qt.id, qt.seq, qt.ref, qt.status, ${d('qt.issue_date')} AS issue_date, qt.total::float AS total, qt.currency, qt.lead_id
         FROM quotes qt JOIN leads l ON l.id = qt.lead_id JOIN contacts c ON c.id = l.contact_id JOIN customers cu ON cu.id = $1
        WHERE (c.id = cu.contact_id OR c.company_id = cu.company_id) AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2))
        ORDER BY qt.created_at DESC LIMIT 100`, [id, scope(req)])).rows;
  }));
});

// Draft → sent → signed, and back while no money has been received. Signing is what makes the account a customer
// and starts its payments; the answer says whether the contract's deal is still open, so the screen can offer to win it.
router.post('/contracts/:id/stage', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { stage } = z.object({ stage: z.enum(STAGES) }).parse(req.body);
  res.json(await req.db(async (q) => {
    const cur = await contractOf(q, req, id);
    const row = (await q('SELECT stage, lead_id, customer_id FROM contracts WHERE id = $1', [id])).rows[0];
    if (stage !== 'draft' && row.stage !== stage) {
      const full = (await q(`SELECT ${C_COLS} FROM contracts c WHERE c.id = $1`, [id])).rows[0];
      const [st] = await withApproval(q, req, [full]);
      if (!['not_needed', 'approved'].includes(st.approval_state)) throw new HttpError(409, 'This contract needs a manager approval first');
    }
    if (row.stage === 'signed' && stage !== 'signed' && (await q('SELECT 1 FROM contract_dues WHERE contract_id = $1 AND paid_at IS NOT NULL LIMIT 1', [id])).rowCount) {
      throw new HttpError(409, 'A contract with payments received stays signed');
    }
    await q("UPDATE contracts SET stage = $2, signed_at = CASE WHEN $2 = 'signed' THEN COALESCE(signed_at, now()) END, sign_date = CASE WHEN $2 = 'signed' THEN COALESCE(sign_date, CURRENT_DATE) ELSE sign_date END WHERE id = $1", [id, stage]);
    if (stage === 'signed') await q('UPDATE customers SET is_prospect = false WHERE id = $1 AND is_prospect', [row.customer_id]);
    if (row.lead_id && row.stage !== stage) await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'contract_stage',$4)", [req.user.tenant_id, row.lead_id, req.user.id, `${cur.title || ''} · ${stage}`]);
    const open = row.lead_id ? (await q("SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.id = $1 AND s.kind = 'open'", [row.lead_id])).rowCount > 0 : false;
    return { id, stage, lead_id: row.lead_id, lead_open: open };
  }));
});

router.delete('/contracts/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  await req.db(async (q) => { await contractOf(q, req, id); await q('DELETE FROM contracts WHERE id = $1', [id]); });
  res.status(204).end();
});

// An amount outside the cycle: a down payment, an extra, a one-time fee.
router.post('/contracts/:id/dues', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), amount: money.positive(), note: z.string().trim().max(200).nullish() }).parse(req.body);
  const row = await req.db(async (q) => {
    await contractOf(q, req, id);
    return (await q('INSERT INTO contract_dues (tenant_id, contract_id, due_date, amount, note, manual) VALUES ($1,$2,$3,$4,$5,true) RETURNING id', [req.user.tenant_id, id, b.due_date, b.amount, b.note || null])).rows[0];
  });
  res.status(201).json(row);
});

// paid / unpaid / cancelled (kept, so the cycle does not bring it back) / restored
router.post('/dues/:id/:action', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const action = z.enum(['pay', 'unpay', 'void', 'restore']).parse(req.params.action);
  // Paying can say how the money came and point at the slip, a file already put among the customer's documents.
  const b = z.object({ paid_at: day, note: z.string().trim().max(200).nullish(),
    method: z.enum(['transfer', 'cash', 'cheque', 'card', 'wallet', 'other']).nullish(), file_id: uuid.nullish() }).parse(req.body || {});
  const n = await req.db(async (q) => {
    const due = (await q(`SELECT d.id, c.customer_id FROM contract_dues d JOIN contracts c ON c.id = d.contract_id JOIN customers cu ON cu.id = c.customer_id WHERE d.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
    if (!due) throw notFound();
    if (action === 'pay' && b.file_id && !(await q('SELECT 1 FROM customer_files WHERE id = $1 AND customer_id = $2', [b.file_id, due.customer_id])).rowCount) throw new HttpError(400, 'Unknown file');
    // Taking a payment back forgets how it was paid; the slip itself stays among the documents.
    const sql = action === 'pay' ? 'paid_at = COALESCE($2::date, CURRENT_DATE), paid_note = $3, paid_by = $4, paid_method = $5, receipt_file_id = $6, voided = false'
      : action === 'unpay' ? 'paid_at = NULL, paid_note = NULL, paid_by = NULL, paid_method = NULL, receipt_file_id = NULL' : action === 'void' ? 'voided = true, paid_at = NULL' : 'voided = false';
    return (await q(`UPDATE contract_dues SET ${sql} WHERE id = $1`, action === 'pay' ? [id, b.paid_at || null, b.note || null, req.user.id, b.method || null, b.file_id || null] : [id])).rowCount;
  });
  if (!n) throw notFound();
  res.json({ id });
});

// Everything owed across customers: late, coming in the next 30 days, or paid lately.
router.get('/dues', async (req, res) => {
  const f = z.object({ state: z.enum(['open', 'overdue', 'upcoming', 'paid']).default('open'), q: z.string().trim().max(80).optional() }).parse(req.query);
  const when = { open: 'd.paid_at IS NULL AND d.due_date <= CURRENT_DATE + 30', overdue: 'd.paid_at IS NULL AND d.due_date < CURRENT_DATE',
    upcoming: 'd.paid_at IS NULL AND d.due_date >= CURRENT_DATE AND d.due_date <= CURRENT_DATE + 90', paid: "d.paid_at IS NOT NULL AND d.paid_at > CURRENT_DATE - 180" }[f.state];
  res.json(await req.db(async (q) => {
    const rows = (await q(
      `SELECT ${D_COLS}, c.title AS contract_title, cu.id AS customer_id, COALESCE(co.name, pc.name) AS customer_name, ou.name AS owner_name
         FROM contract_dues d JOIN contracts c ON c.id = d.contract_id JOIN customers cu ON cu.id = c.customer_id
         LEFT JOIN companies co ON co.id = cu.company_id LEFT JOIN contacts pc ON pc.id = cu.contact_id LEFT JOIN users ou ON ou.id = cu.owner_id
        WHERE ${VISIBLE} AND c.stage = 'signed' AND NOT d.voided AND (c.status = 'active' OR d.paid_at IS NOT NULL OR d.due_date <= CURRENT_DATE) AND ${when}
          AND ($2::text IS NULL OR co.name ILIKE '%' || $2 || '%' OR pc.name ILIKE '%' || $2 || '%' OR c.title ILIKE '%' || $2 || '%')
        ORDER BY ${f.state === 'paid' ? 'd.paid_at DESC' : 'd.due_date'} LIMIT 500`, [scope(req), f.q || null])).rows;
    const totals = (await q(
      `SELECT COALESCE(sum(d.amount) FILTER (WHERE d.due_date < CURRENT_DATE), 0)::float AS overdue,
              COALESCE(sum(d.amount) FILTER (WHERE d.due_date >= CURRENT_DATE AND d.due_date <= CURRENT_DATE + 30), 0)::float AS next30,
              count(*) FILTER (WHERE d.due_date < CURRENT_DATE)::int AS overdue_count
         FROM contract_dues d JOIN contracts c ON c.id = d.contract_id JOIN customers cu ON cu.id = c.customer_id
        WHERE ${VISIBLE} AND c.stage = 'signed' AND d.paid_at IS NULL AND NOT d.voided AND (c.status = 'active' OR d.due_date <= CURRENT_DATE)`, [scope(req)])).rows[0];
    return { items: rows, totals };
  }));
});

export default router;
