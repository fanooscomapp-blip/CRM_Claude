import { HttpError } from './errors.js';
import { sanitizeCustom } from './custom.js';

// Phones are stored as digits with an optional leading + so the same number always matches.
export function normalizePhone(v) {
  if (v == null) return null;
  let s = String(v).replace(/[^0-9+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  s = s[0] === '+' ? '+' + s.slice(1).replace(/\+/g, '') : s.replace(/\+/g, '');
  return s.length >= 5 ? s : null;
}

export async function findOrCreateCompany(q, req, name) {
  const clean = (name || '').trim();
  if (!clean) return null;
  const found = await q('SELECT id FROM companies WHERE lower(name) = lower($1)', [clean]);
  if (found.rows[0]) return found.rows[0].id;
  return (await q('INSERT INTO companies (tenant_id, name, created_by) VALUES ($1,$2,$3) RETURNING id',
    [req.user.tenant_id, clean, req.user.id])).rows[0].id;
}

// A phone number identifies one contact per company account: reuse it instead of duplicating the person.
export async function findOrCreateContact(q, req, { name, phone, email, company }) {
  const p = normalizePhone(phone);
  if (p) {
    const found = await q('SELECT id FROM contacts WHERE phone = $1', [p]);
    if (found.rows[0]) return { id: found.rows[0].id, reused: true };
  }
  const companyId = await findOrCreateCompany(q, req, company);
  const { rows } = await q(
    'INSERT INTO contacts (tenant_id, name, phone, email, company_id, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [req.user.tenant_id, name, p, (email || '').trim() || null, companyId, req.user.id]);
  return { id: rows[0].id, reused: false };
}

// Apply edits to a contact. `fields` may contain name / phone / email / company / position / notes.
export async function updateContact(q, req, id, fields) {
  const sets = []; const params = [id];
  const add = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  if (fields.name !== undefined) add('name', fields.name);
  if (fields.phone !== undefined) add('phone', normalizePhone(fields.phone));
  if (fields.email !== undefined) add('email', (fields.email || '').trim() || null);
  if (fields.position !== undefined) add('position', (fields.position || '').trim() || null);
  if (fields.notes !== undefined) add('notes', (fields.notes || '').trim() || null);
  if (fields.company !== undefined) add('company_id', await findOrCreateCompany(q, req, fields.company));
  const custom = await sanitizeCustom(q, 'contact', fields.custom);
  if (custom) { params.push(JSON.stringify(custom)); sets.push(`custom = custom || $${params.length}::jsonb`); }
  if (!sets.length) return;
  try {
    await q('SAVEPOINT contact_edit');
    await q(`UPDATE contacts SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, params);
    await q('RELEASE SAVEPOINT contact_edit');
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Another contact already has this phone');
    throw err;
  }
}

export const notify = (q, tenantId, userId, type, title, { leadId = null, taskId = null, dueAt = null } = {}) => q(
  'INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, task_id, due_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
  [tenantId, userId, type, title, leadId, taskId, dueAt]);
