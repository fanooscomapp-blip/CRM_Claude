import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { pool, systemQuery } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { DEFAULT_ROLES, defaultStages, defaultPipelineName } from '../lib/permissions.js';
import { requireAnySession, requireAuth, signToken, signPlatformToken } from '../middleware/auth.js';
import { config } from '../lib/config.js';
import { sendMail } from '../lib/mailer.js';

const router = Router();

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role_name, permissions: u.permissions,
  tenant: { id: u.tenant_id, name: u.tenant_name },
  plan: u.plan?.name ? u.plan : null,
});

const registerSchema = z.object({
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  lang: z.enum(['ar', 'en']).default('ar'),
});

// Company signup: creates the tenant (pending approval), its default roles and pipeline, and the
// first admin user. Nobody can sign in until a platform admin approves the company.
router.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query(
      'SELECT 1 FROM users WHERE lower(email) = $1 UNION ALL SELECT 1 FROM platform_admins WHERE lower(email) = $1', [body.email]);
    if (exists.rowCount) throw new HttpError(409, 'Email already registered');
    const tenant = (await client.query(
      `INSERT INTO tenants (name, status, plan_id) VALUES ($1, 'pending', (SELECT id FROM plans WHERE is_default))
       RETURNING id`, [body.company])).rows[0];
    let adminRoleId;
    for (const role of DEFAULT_ROLES) {
      const r = await client.query(
        'INSERT INTO roles (tenant_id, name, permissions, is_system) VALUES ($1,$2,$3,$4) RETURNING id',
        [tenant.id, role.name, JSON.stringify(role.permissions), role.name === 'Admin']);
      if (role.name === 'Admin') adminRoleId = r.rows[0].id;
    }
    const pipeline = (await client.query(
      'INSERT INTO pipelines (tenant_id, name, is_default) VALUES ($1,$2,true) RETURNING id', [tenant.id, defaultPipelineName(body.lang)])).rows[0];
    for (const [i, s] of defaultStages(body.lang).entries()) {
      await client.query('INSERT INTO stages (tenant_id, pipeline_id, name, position, kind) VALUES ($1,$2,$3,$4,$5)',
        [tenant.id, pipeline.id, s.name, i, s.kind]);
    }
    await client.query(
      'INSERT INTO users (tenant_id, role_id, name, email, password_hash) VALUES ($1,$2,$3,$4,$5)',
      [tenant.id, adminRoleId, body.name, body.email, await bcrypt.hash(body.password, 10)]);
    await client.query('COMMIT');
    res.status(201).json({ status: 'pending' });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') throw new HttpError(409, 'Email already registered');
    throw err;
  } finally {
    client.release();
  }
});

const DUMMY_HASH = '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';

router.post('/login', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase(), password: z.string() }).parse(req.body);

  const admin = (await systemQuery('SELECT id, password_hash FROM platform_admins WHERE lower(email) = $1', [body.email])).rows[0];
  if (admin) {
    if (!(await bcrypt.compare(body.password, admin.password_hash))) throw new HttpError(401, 'Invalid email or password');
    return res.json({ token: signPlatformToken(admin) });
  }

  const { rows } = await systemQuery(
    `SELECT u.id, u.tenant_id, u.password_hash, u.is_active, t.status FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1`, [body.email]);
  const user = rows[0];
  const ok = await bcrypt.compare(body.password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw new HttpError(401, 'Invalid email or password');
  // Only revealed after a correct password.
  if (user.status === 'pending') throw new HttpError(403, 'Company pending approval');
  if (user.status !== 'active') throw new HttpError(403, 'Company suspended');
  res.json({ token: signToken(user) });
});

router.get('/me', requireAnySession, (req, res) =>
  res.json(req.admin ? { platform: true, name: req.admin.name, email: req.admin.email } : publicUser(req.user)));

const newPassword = z.string().min(8).max(200);
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

router.post('/change-password', requireAuth, async (req, res) => {
  const body = z.object({ current: z.string(), password: newPassword }).parse(req.body);
  const { rows } = await systemQuery('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(body.current, rows[0].password_hash))) throw new HttpError(400, 'Current password is incorrect');
  await systemQuery('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user.id, await bcrypt.hash(body.password, 10)]);
  res.json({ ok: true });
});

// Always answers the same way, so it cannot be used to discover which emails are registered.
router.post('/forgot', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email(), lang: z.enum(['ar', 'en']).default('ar') }).parse(req.body);
  const { rows } = await systemQuery(
    `SELECT u.id, u.email FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1 AND u.is_active AND t.status = 'active'`, [body.email]);
  if (rows[0]) {
    const token = crypto.randomBytes(32).toString('hex');
    await systemQuery(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [rows[0].id, sha256(token)]);
    const link = `${config.publicUrl || `${req.protocol}://${req.get('host')}`}/?reset=${token}`;
    const mail = body.lang === 'en'
      ? { subject: 'Reset your password', text: `Use this link to choose a new password (valid for one hour):\n\n${link}\n\nIf you did not ask for this, ignore this email.` }
      : { subject: 'إعادة تعيين كلمة المرور', text: `استخدم هذا الرابط لاختيار كلمة مرور جديدة (صالح لمدة ساعة):\n\n${link}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.` };
    await sendMail({ to: rows[0].email, ...mail }).catch((err) => console.error('reset email failed:', err.message));
  }
  res.json({ ok: true });
});

router.post('/reset', async (req, res) => {
  const body = z.object({ token: z.string().min(20).max(200), password: newPassword }).parse(req.body);
  const { rows } = await systemQuery(
    `UPDATE password_resets SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`, [sha256(body.token)]);
  if (!rows[0]) throw new HttpError(400, 'Reset link is invalid or expired');
  await systemQuery('UPDATE users SET password_hash = $2 WHERE id = $1', [rows[0].user_id, await bcrypt.hash(body.password, 10)]);
  await systemQuery('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [rows[0].user_id]);
  res.json({ ok: true });
});

export default router;
