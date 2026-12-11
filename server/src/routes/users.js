import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { PERMISSIONS } from '../lib/permissions.js';
import { requirePermission } from '../middleware/auth.js';
import { assertUserSlot } from '../lib/limits.js';
import crypto from 'node:crypto';
import { issueLink } from '../lib/tokens.js';
import { systemQuery } from '../db/index.js';
import { AVAILABLE_SQL } from '../lib/distribution.js';

const router = Router();

// A company on a free trial can send only a few invitations a day, so a throwaway account cannot use the
// platform's mail server to send email to strangers. Paying companies and companies with no end date are not capped.
const INVITES_PER_DAY = 10;
const assertInviteAllowance = async (req) => {
  if (!req.user.trial_ends_at || req.user.paid_until) return;
  const { rows } = await systemQuery(
    `SELECT count(*)::int AS n FROM password_resets pr JOIN users u ON u.id = pr.user_id
      WHERE u.tenant_id = $1 AND pr.kind = 'invite' AND pr.created_at > now() - interval '24 hours'`, [req.user.tenant_id]);
  if (rows[0].n >= INVITES_PER_DAY) throw new HttpError(429, 'Daily invitation limit reached');
};
const uuid = z.string().uuid();

// Anyone signed in can list teammates (needed for assigning leads).
router.get('/users', async (req, res) => {
  const { rows } = await req.db((q) => q(
    `SELECT u.id, u.name, u.email, u.is_active, u.invite_pending, u.role_id, r.name AS role, u.manager_id, m.name AS manager_name, u.code,
            u.is_available, (${AVAILABLE_SQL}) AS available_now,
            EXISTS (SELECT 1 FROM user_leaves lv WHERE lv.user_id = u.id AND CURRENT_DATE BETWEEN lv.starts_on AND lv.ends_on) AS on_leave
       FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN users m ON m.id = u.manager_id ORDER BY u.created_at`));
  // assignable: may the current user hand work to this person (everyone, or only their own team)?
  res.json(rows.map((u) => ({ ...u, assignable: !req.scopeIds || req.scopeIds.includes(u.id) })));
});

// A manager must not sit below the person they manage: walk up from the proposed manager and look for the user.
const assertNoLoop = async (q, userId, managerId) => {
  if (!managerId) return;
  if (managerId === userId) throw new HttpError(400, 'A user cannot be their own manager');
  const { rows } = await q(
    `WITH RECURSIVE up AS (SELECT id, manager_id FROM users WHERE id = $1
       UNION SELECT u.id, u.manager_id FROM users u JOIN up ON u.id = up.manager_id)
     SELECT 1 FROM up WHERE id = $2`, [managerId, userId]);
  if (rows.length) throw new HttpError(400, 'This would create a loop in the hierarchy');
};

// Add a teammate. Without a password the user is invited by email and chooses their own password;
// if email is not configured the one-time link is returned so the admin can pass it on.
router.post('/users', requirePermission('users.manage'), async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8).max(200).optional(),
    role_id: uuid,
    manager_id: uuid.nullish(),
    lang: z.enum(['ar', 'en']).default('ar'),
  }).parse(req.body);
  const invite = !body.password;
  if (invite) await assertInviteAllowance(req);
  const hash = await bcrypt.hash(body.password || crypto.randomBytes(24).toString('hex'), 10);
  try {
    const { rows } = await req.db(async (q) => {
      await assertUserSlot(q);
      return q(
        `INSERT INTO users (tenant_id, role_id, name, email, password_hash, invite_pending, manager_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, name, email, is_active, role_id, invite_pending, manager_id`,
        [req.user.tenant_id, body.role_id, body.name, body.email, hash, invite, body.manager_id ?? null]);
    });
    const out = { ...rows[0] };
    if (invite) {
      const r = await issueLink(req, { userId: out.id, email: out.email, kind: 'invite', lang: body.lang, company: req.user.tenant_name });
      out.invite_sent = r.sent;
      if (!r.sent) out.invite_link = r.link;
    }
    res.status(201).json(out);
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Email already registered');
    if (err.code === '23503') throw new HttpError(400, 'Unknown role or manager');
    throw err;
  }
});

router.post('/users/:id/invite', requirePermission('users.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const lang = z.enum(['ar', 'en']).default('ar').parse(req.body?.lang);
  await assertInviteAllowance(req);
  const { rows } = await req.db((q) => q('SELECT id, email FROM users WHERE id = $1 AND invite_pending AND is_active', [id]));
  if (!rows[0]) throw notFound();
  const r = await issueLink(req, { userId: id, email: rows[0].email, kind: 'invite', lang, company: req.user.tenant_name });
  res.json(r.sent ? { invite_sent: true } : { invite_sent: false, invite_link: r.link });
});

router.patch('/users/:id', requirePermission('users.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    role_id: uuid.optional(),
    is_active: z.boolean().optional(),
    password: z.string().min(8).max(200).optional(),
    manager_id: uuid.nullable().optional(),
    // A short code of the person's own, unique in the company; it can be part of their quote numbers.
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, 'The code is 1 to 6 letters or digits').nullable().optional(),
  }).parse(req.body);
  if (id === req.user.id && (body.is_active === false || body.role_id)) {
    throw new HttpError(400, 'You cannot change your own role or deactivate yourself');
  }
  const hash = body.password ? await bcrypt.hash(body.password, 10) : null;
  try {
    const { rows } = await req.db(async (q) => {
      if (body.is_active === true) {
        const cur = await q('SELECT is_active FROM users WHERE id = $1', [id]);
        if (cur.rows[0] && !cur.rows[0].is_active) await assertUserSlot(q);
      }
      if (body.manager_id !== undefined) {
        await assertNoLoop(q, id, body.manager_id);
        await q('UPDATE users SET manager_id = $2 WHERE id = $1', [id, body.manager_id]);
      }
      return q(
        `UPDATE users SET name = COALESCE($2, name), role_id = COALESCE($3, role_id),
                is_active = COALESCE($4, is_active), password_hash = COALESCE($5, password_hash),
                invite_pending = invite_pending AND $5 IS NULL, code = CASE WHEN $6::boolean THEN $7 ELSE code END
          WHERE id = $1 RETURNING id, name, email, is_active, role_id, code`,
        [id, body.name ?? null, body.role_id ?? null, body.is_active ?? null, hash, body.code !== undefined, body.code ?? null]);
    });
    if (!rows[0]) throw notFound();
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505' && err.constraint === 'users_code_key') throw new HttpError(409, 'This code is used by another person');
    if (err.code === '23503') throw new HttpError(400, 'Unknown role or manager');
    throw err;
  }
});

// Availability can be changed by the person themselves, by whoever manages users,
// or by a manager for the people in their team.
const canSetAvailability = (req, userId) =>
  userId === req.user.id || req.can('users.manage') || (req.can('leads.assign') && (!req.scopeIds || req.scopeIds.includes(userId)));

router.patch('/users/:id/availability', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { is_available } = z.object({ is_available: z.boolean() }).parse(req.body);
  if (!canSetAvailability(req, id)) throw new HttpError(403, 'Forbidden');
  const { rows } = await req.db((q) => q('UPDATE users SET is_available = $2 WHERE id = $1 RETURNING id, is_available', [id, is_available]));
  if (!rows[0]) throw notFound();
  res.json(rows[0]);
});

router.get('/users/:id/leaves', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { rows } = await req.db((q) => q(
    `SELECT id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on, note
       FROM user_leaves WHERE user_id = $1 AND ends_on >= CURRENT_DATE - 30 ORDER BY starts_on`, [id]));
  res.json(rows);
});

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
router.post('/users/:id/leaves', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ starts_on: day, ends_on: day, note: z.string().trim().max(200).nullish() }).parse(req.body);
  if (b.ends_on < b.starts_on) throw new HttpError(400, 'The end date is before the start date');
  if (!canSetAvailability(req, id)) throw new HttpError(403, 'Forbidden');
  try {
    const { rows } = await req.db((q) => q(
      'INSERT INTO user_leaves (tenant_id, user_id, starts_on, ends_on, note) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [req.user.tenant_id, id, b.starts_on, b.ends_on, b.note || null]));
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw notFound();
    throw err;
  }
});

router.delete('/leaves/:id', async (req, res) => {
  const id = uuid.parse(req.params.id);
  await req.db(async (q) => {
    const lv = (await q('SELECT user_id FROM user_leaves WHERE id = $1', [id])).rows[0];
    if (!lv) throw notFound();
    if (!canSetAvailability(req, lv.user_id)) throw new HttpError(403, 'Forbidden');
    await q('DELETE FROM user_leaves WHERE id = $1', [id]);
  });
  res.status(204).end();
});

router.get('/roles', async (req, res) => {
  const { rows } = await req.db((q) => q('SELECT id, name, permissions, is_system, scope FROM roles ORDER BY is_system DESC, created_at, name'));
  res.json({ roles: rows, allPermissions: PERMISSIONS });
});

const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  permissions: z.array(z.string()).transform((list) => list.filter((p) => PERMISSIONS.includes(p))),
  scope: z.enum(['own', 'team', 'all']).default('own'),
});

router.post('/roles', requirePermission('roles.manage'), async (req, res) => {
  const body = roleSchema.parse(req.body);
  try {
    const { rows } = await req.db((q) => q(
      'INSERT INTO roles (tenant_id, name, permissions, scope) VALUES ($1,$2,$3,$4) RETURNING id, name, permissions, is_system, scope',
      [req.user.tenant_id, body.name, JSON.stringify(body.permissions), body.scope]));
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Role name already used');
    throw err;
  }
});

router.patch('/roles/:id', requirePermission('roles.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = roleSchema.parse(req.body);
  const { rows } = await req.db((q) => q(
    `UPDATE roles SET name = $2, permissions = $3, scope = $4 WHERE id = $1 AND NOT is_system
     RETURNING id, name, permissions, is_system, scope`, [id, body.name, JSON.stringify(body.permissions), body.scope]));
  if (!rows[0]) throw new HttpError(400, 'Role not found or is the built-in Admin role');
  res.json(rows[0]);
});

export default router;
