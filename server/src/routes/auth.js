import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, systemQuery } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { DEFAULT_ROLES, DEFAULT_STAGES } from '../lib/permissions.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role_name, permissions: u.permissions,
  tenant: { id: u.tenant_id, name: u.tenant_name },
});

const registerSchema = z.object({
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
});

// Company signup: creates the tenant, its default roles and pipeline, and the first admin user.
router.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query('SELECT 1 FROM users WHERE lower(email) = $1', [body.email]);
    if (exists.rowCount) throw new HttpError(409, 'Email already registered');
    const tenant = (await client.query('INSERT INTO tenants (name) VALUES ($1) RETURNING id', [body.company])).rows[0];
    let adminRoleId;
    for (const role of DEFAULT_ROLES) {
      const r = await client.query(
        'INSERT INTO roles (tenant_id, name, permissions, is_system) VALUES ($1,$2,$3,$4) RETURNING id',
        [tenant.id, role.name, JSON.stringify(role.permissions), role.name === 'Admin']);
      if (role.name === 'Admin') adminRoleId = r.rows[0].id;
    }
    const pipeline = (await client.query(
      'INSERT INTO pipelines (tenant_id, name, is_default) VALUES ($1,$2,true) RETURNING id', [tenant.id, 'المبيعات'])).rows[0];
    for (const [i, s] of DEFAULT_STAGES.entries()) {
      await client.query('INSERT INTO stages (tenant_id, pipeline_id, name, position, kind) VALUES ($1,$2,$3,$4,$5)',
        [tenant.id, pipeline.id, s.name, i, s.kind]);
    }
    const user = (await client.query(
      'INSERT INTO users (tenant_id, role_id, name, email, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id, tenant_id',
      [tenant.id, adminRoleId, body.name, body.email, await bcrypt.hash(body.password, 10)])).rows[0];
    await client.query('COMMIT');
    res.status(201).json({ token: signToken(user) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') throw new HttpError(409, 'Email already registered');
    throw err;
  } finally {
    client.release();
  }
});

router.post('/login', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase(), password: z.string() }).parse(req.body);
  const { rows } = await systemQuery(
    `SELECT u.id, u.tenant_id, u.password_hash FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1 AND u.is_active AND t.is_active`, [body.email]);
  const user = rows[0];
  const ok = await bcrypt.compare(body.password, user?.password_hash || '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
  if (!user || !ok) throw new HttpError(401, 'Invalid email or password');
  res.json({ token: signToken(user) });
});

router.get('/me', requireAuth, (req, res) => res.json(publicUser(req.user)));

export default router;
