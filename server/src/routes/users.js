import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { PERMISSIONS } from '../lib/permissions.js';
import { requirePermission } from '../middleware/auth.js';
import { assertUserSlot } from '../lib/limits.js';

const router = Router();
const uuid = z.string().uuid();

// Anyone signed in can list teammates (needed for assigning leads).
router.get('/users', async (req, res) => {
  const { rows } = await req.db((q) => q(
    `SELECT u.id, u.name, u.email, u.is_active, u.role_id, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.created_at`));
  res.json(rows);
});

router.post('/users', requirePermission('users.manage'), async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8).max(200),
    role_id: uuid,
  }).parse(req.body);
  const hash = await bcrypt.hash(body.password, 10);
  try {
    const { rows } = await req.db(async (q) => {
      await assertUserSlot(q);
      return q(
        `INSERT INTO users (tenant_id, role_id, name, email, password_hash)
         VALUES ($1,$2,$3,$4,$5) RETURNING id, name, email, is_active, role_id`,
        [req.user.tenant_id, body.role_id, body.name, body.email, hash]);
    });
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'Email already registered');
    if (err.code === '23503') throw new HttpError(400, 'Unknown role');
    throw err;
  }
});

router.patch('/users/:id', requirePermission('users.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const body = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    role_id: uuid.optional(),
    is_active: z.boolean().optional(),
    password: z.string().min(8).max(200).optional(),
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
      return q(
        `UPDATE users SET name = COALESCE($2, name), role_id = COALESCE($3, role_id),
                is_active = COALESCE($4, is_active), password_hash = COALESCE($5, password_hash)
          WHERE id = $1 RETURNING id, name, email, is_active, role_id`,
        [id, body.name ?? null, body.role_id ?? null, body.is_active ?? null, hash]);
    });
    if (!rows[0]) throw notFound();
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown role');
    throw err;
  }
});

router.get('/roles', async (req, res) => {
  const { rows } = await req.db((q) => q('SELECT id, name, permissions, is_system FROM roles ORDER BY created_at'));
  res.json({ roles: rows, allPermissions: PERMISSIONS });
});

const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  permissions: z.array(z.enum(PERMISSIONS)),
});

router.post('/roles', requirePermission('roles.manage'), async (req, res) => {
  const body = roleSchema.parse(req.body);
  try {
    const { rows } = await req.db((q) => q(
      'INSERT INTO roles (tenant_id, name, permissions) VALUES ($1,$2,$3) RETURNING id, name, permissions, is_system',
      [req.user.tenant_id, body.name, JSON.stringify(body.permissions)]));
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
    `UPDATE roles SET name = $2, permissions = $3 WHERE id = $1 AND NOT is_system
     RETURNING id, name, permissions, is_system`, [id, body.name, JSON.stringify(body.permissions)]));
  if (!rows[0]) throw new HttpError(400, 'Role not found or is the built-in Admin role');
  res.json(rows[0]);
});

export default router;
