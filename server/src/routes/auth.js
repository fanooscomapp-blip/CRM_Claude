import { logEvent } from '../lib/events.js';
import { matchStep, hashCode } from '../lib/totp.js';
import { decrypt } from '../lib/crypto.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { normalizePhone } from '../lib/contacts.js';
import { pool, systemQuery } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { DEFAULT_ROLES, defaultStages, defaultPipelineName } from '../lib/permissions.js';
import { requireAnySession, requireAuth, signToken, signPlatformToken, signMfaTicket, readMfaTicket } from '../middleware/auth.js';
import { config } from '../lib/config.js';
import { issueLink, sha256 } from '../lib/tokens.js';
import { isDisposable } from '../lib/disposable.js';
import { verifyHuman } from '../lib/captcha.js';
import { mailConfigured, sendMail } from '../lib/mailer.js';

const router = Router();

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role_name, permissions: u.permissions,
  tenant: { id: u.tenant_id, name: u.tenant_name, week_start: u.week_start ?? 0 },
  plan: u.plan?.name ? u.plan : null,
  scope: u.scope,
  subscription: { trial_ends_at: u.trial_ends_at, paid_until: u.paid_until },
});

// A sign-up mobile number in international form. People type it the local way (010...), so a number without
// a country code takes the code of the country they signed up from; one we cannot place is kept as typed.
const DIAL = { EG: '20', SA: '966', AE: '971', KW: '965', QA: '974', BH: '973', OM: '968', JO: '962', IQ: '964', LB: '961', PS: '970', SY: '963', YE: '967', LY: '218', TN: '216', DZ: '213', MA: '212', SD: '249', TR: '90' };
export function signupPhone(raw, country) {
  const p = normalizePhone(raw);
  if (!p) return null;
  const digits = p.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (p.startsWith('+')) return p;
  const code = DIAL[country];
  if (!code) return p;
  if (digits.startsWith(code) && digits.length > code.length + 7) return `+${digits}`;
  return `+${code}${digits.replace(/^0+/, '')}`;
}

const registerSchema = z.object({
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  phone: z.string().trim().min(6).max(30),                // the person's mobile, so the platform can help them get started
  lang: z.enum(['ar', 'en']).default('ar'),
  plan_id: z.string().uuid().optional(),                 // a plan chosen on the public page
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  website: z.string().max(200).optional(),               // not a real field: hidden from people, filled in by scripts
  captcha: z.string().max(4000).optional(),              // the answer from the "are you a person" check, when it is on
});

// Company signup: creates the tenant (pending approval), its default roles and pipeline, and the
// first admin user. Nobody can sign in until a platform admin approves the company.
router.post('/register', async (req, res) => {
  const body = registerSchema.parse(req.body);
  // A script filled the hidden field: answer as if it worked and create nothing.
  if (body.website) return res.status(201).json({ status: 'pending' });
  if (isDisposable(body.email)) throw new HttpError(400, 'Please use a permanent email address');
  const phone = signupPhone(body.phone, body.country);
  if (!phone) throw new HttpError(400, 'Enter a valid mobile number');
  if (!(await verifyHuman(body.captcha, req.ip))) throw new HttpError(400, 'Please confirm you are not a robot');
  const mustVerify = await mailConfigured(); // with email set up, the address has to be confirmed before the account opens
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query(
      'SELECT 1 FROM users WHERE lower(email) = $1 UNION ALL SELECT 1 FROM platform_admins WHERE lower(email) = $1', [body.email]);
    if (exists.rowCount) throw new HttpError(409, 'Email already registered');
    // The platform decides how signups start: a free trial that begins at once, or waiting for an admin's approval.
    const mode = (await client.query("SELECT value FROM platform_settings WHERE key = 'signup'")).rows[0]?.value?.mode || 'trial';
    const plan = (await client.query(
      'SELECT id, trial_days FROM plans WHERE (id = $1 AND is_public) OR (is_default AND $1::uuid IS NULL) ORDER BY is_default LIMIT 1', [body.plan_id || null])).rows[0]
      || (await client.query('SELECT id, trial_days FROM plans WHERE is_default')).rows[0];
    const trial = mode === 'trial';
    const tenant = (await client.query(
      `INSERT INTO tenants (name, status, plan_id, country, trial_ends_at, phone)
       VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() + make_interval(days => $6) END, $7) RETURNING id`,
      [body.company, trial ? 'active' : 'pending', plan?.id || null, body.country || null, trial, plan?.trial_days ?? 14, phone])).rows[0];
    let adminRoleId;
    for (const role of DEFAULT_ROLES) {
      const r = await client.query(
        'INSERT INTO roles (tenant_id, name, permissions, is_system, scope) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [tenant.id, role.name, JSON.stringify(role.permissions), role.name === 'Admin', role.scope]);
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
    const user = (await systemQuery('SELECT id, tenant_id FROM users WHERE lower(email) = $1', [body.email])).rows[0];
    notifyAdmins(body, trial);
    logEvent(tenant.id, 'signup', { user: { name: body.name, email: body.email }, ip: req.ip, detail: { country: body.country || null, start: trial ? 'trial' : 'approval', lang: body.lang, confirm_email: mustVerify } });
    if (!trial) return res.status(201).json({ status: 'pending' });
    if (mustVerify) {
      await systemQuery('UPDATE users SET email_verify_pending = true WHERE id = $1', [user.id]);
      await issueLink(req, { userId: user.id, email: body.email, kind: 'verify', lang: body.lang });
      return res.status(201).json({ status: 'verify' });
    }
    res.status(201).json({ status: 'active', token: signToken(user) }); // no email service: signed in straight away
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') throw new HttpError(409, 'Email already registered');
    throw err;
  } finally {
    client.release();
  }
});

const DUMMY_HASH = '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';

// Wrong passwords are counted per account, whatever address they come from: after a few in a row the account rests for a
// while, so a password cannot be guessed by trying thousands. Kept in memory: a restart only forgives, never blocks.
const MAX_FAILS = Number(process.env.LOGIN_MAX_FAILS || 8); const FAIL_WINDOW = 15 * 60 * 1000;
const fails = new Map();
const failed = (email) => {
  const now = Date.now(); const f = fails.get(email);
  fails.set(email, f && now - f.first < FAIL_WINDOW ? { ...f, n: f.n + 1 } : { first: now, n: 1 });
  if (fails.size > 20000) for (const [k, v] of fails) if (now - v.first >= FAIL_WINDOW) fails.delete(k);
};
const locked = (email) => { const f = fails.get(email); return Boolean(f && f.n >= MAX_FAILS && Date.now() - f.first < FAIL_WINDOW); };

router.post('/login', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200), remember: z.boolean().optional() }).parse(req.body);
  if (locked(body.email)) throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes or reset your password.');

  const admin = (await systemQuery('SELECT id, password_hash, totp_enabled FROM platform_admins WHERE lower(email) = $1', [body.email])).rows[0];
  if (admin) {
    if (!admin.password_hash || !(await bcrypt.compare(body.password, admin.password_hash))) { failed(body.email); throw new HttpError(401, 'Invalid email or password'); }
    // With two-step sign-in on, the password alone gives only a short-lived ticket; the code turns it into a session.
    if (admin.totp_enabled) return res.json({ mfa: true, ticket: signMfaTicket(admin) });
    fails.delete(body.email);
    return res.json({ token: signPlatformToken(admin) });
  }

  const { rows } = await systemQuery(
    `SELECT u.id, u.tenant_id, u.password_hash, u.is_active, u.email_verify_pending, t.status FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1`, [body.email]);
  const user = rows[0];
  const ok = await bcrypt.compare(body.password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok || !user.is_active) { failed(body.email); throw new HttpError(401, 'Invalid email or password'); }
  fails.delete(body.email);
  // Only revealed after a correct password.
  if (user.status === 'pending') throw new HttpError(403, 'Company pending approval');
  if (user.status !== 'active') throw new HttpError(403, 'Company suspended');
  if (user.email_verify_pending) throw new HttpError(403, 'Email not verified');
  systemQuery('UPDATE users SET last_login_at = now() WHERE id = $1 RETURNING name, email', [user.id])
    .then((r) => logEvent(user.tenant_id, 'login', { user: { id: user.id, ...r.rows[0] }, ip: req.ip })).catch(() => {});
  res.json({ token: signToken(user, body.remember === true) }); // platform admins always get the short session
});


// Second step for a platform admin: the six digits from the authenticator app, or one of the recovery codes.
router.post('/mfa', async (req, res) => {
  const body = z.object({ ticket: z.string().max(600), code: z.string().trim().min(6).max(20) }).parse(req.body);
  const claims = readMfaTicket(body.ticket);
  if (!claims) throw new HttpError(401, 'Sign in again');
  const admin = (await systemQuery('SELECT id, email, totp_enabled, totp_secret_enc, totp_last_step, recovery_hashes FROM platform_admins WHERE id = $1', [claims.sub])).rows[0];
  if (!admin || !admin.totp_enabled) throw new HttpError(401, 'Sign in again');
  const email = admin.email.toLowerCase();
  if (locked(email)) throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes or reset your password.');
  const step = matchStep(decrypt(admin.totp_secret_enc), body.code, admin.totp_last_step);
  if (step !== null) {
    await systemQuery('UPDATE platform_admins SET totp_last_step = $2 WHERE id = $1', [admin.id, step]);
  } else {
    const h = hashCode(body.code); const left = (admin.recovery_hashes || []).filter((x) => x !== h);
    if (left.length === (admin.recovery_hashes || []).length) { failed(email); throw new HttpError(401, 'Wrong code'); }
    await systemQuery('UPDATE platform_admins SET recovery_hashes = $2 WHERE id = $1', [admin.id, JSON.stringify(left)]); // used once, gone
  }
  fails.delete(email);
  res.json({ token: signPlatformToken(admin) });
});
router.get('/me', requireAnySession, (req, res) =>
  res.json(req.admin ? { platform: true, name: req.admin.name, email: req.admin.email } : publicUser(req.user)));

const newPassword = z.string().min(8).max(200);

router.post('/change-password', requireAuth, async (req, res) => {
  const body = z.object({ current: z.string(), password: newPassword }).parse(req.body);
  const { rows } = await systemQuery('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(body.current, rows[0].password_hash))) throw new HttpError(400, 'Current password is incorrect');
  await systemQuery("UPDATE users SET password_hash = $2, sessions_valid_from = date_trunc('second', now()) WHERE id = $1", [req.user.id, await bcrypt.hash(body.password, 10)]);
  logEvent(req.user.tenant_id, 'password_changed', { user: req.user, ip: req.ip });
  // Every other device is signed out; this one carries on with a fresh session.
  res.json({ ok: true, token: signToken(req.user, req.remembered) });
});

// Always answers the same way, so it cannot be used to discover which emails are registered.
router.post('/forgot', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email(), lang: z.enum(['ar', 'en']).default('ar') }).parse(req.body);
  const { rows } = await systemQuery(
    `SELECT u.id, u.email FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE lower(u.email) = $1 AND u.is_active AND t.status = 'active'`, [body.email]);
  if (rows[0]) await issueLink(req, { userId: rows[0].id, email: rows[0].email, kind: 'reset', lang: body.lang });
  res.json({ ok: true });
});

// An invited platform admin chooses a password; the invitation works once.
// Tells the platform admins that a company signed up, so a suspicious one can be stopped early. Never blocks the signup.
function notifyAdmins(body, trial) {
  systemQuery('SELECT email FROM platform_admins WHERE password_hash IS NOT NULL').then(({ rows }) => Promise.all(rows.map((a) => sendMail({
    to: a.email, subject: `New company signed up: ${body.company}`,
    text: `Company: ${body.company}\nOwner: ${body.name} <${body.email}>\nCountry: ${body.country || '-'}\nStart: ${trial ? 'free trial' : 'waiting for your approval'}`,
  })))).catch((err) => console.warn(`signup notice failed: ${err.message}`));
}

// The link from the confirmation email: the address is real, the account opens and the person is signed in.
router.post('/verify', async (req, res) => {
  const body = z.object({ token: z.string().min(20).max(200) }).parse(req.body);
  const { rows } = await systemQuery(
    `UPDATE password_resets SET used_at = now() WHERE token_hash = $1 AND kind = 'verify' AND used_at IS NULL AND expires_at > now() RETURNING user_id`, [sha256(body.token)]);
  if (!rows[0]) throw new HttpError(400, 'Verification link is invalid or expired');
  const user = (await systemQuery('UPDATE users SET email_verify_pending = false, email_verified_at = now(), last_login_at = now() WHERE id = $1 RETURNING id, tenant_id, name, email', [rows[0].user_id])).rows[0];
  logEvent(user.tenant_id, 'email_verified', { user, ip: req.ip });
  res.json({ token: signToken(user) });
});

// Sends the confirmation email again. Answers the same whether or not the address is waiting, so it reveals nothing.
router.post('/resend-verification', async (req, res) => {
  const body = z.object({ email: z.string().trim().toLowerCase().email(), lang: z.enum(['ar', 'en']).default('ar') }).parse(req.body);
  const { rows } = await systemQuery('SELECT id, email FROM users WHERE lower(email) = $1 AND email_verify_pending AND is_active', [body.email]);
  if (rows[0]) await issueLink(req, { userId: rows[0].id, email: rows[0].email, kind: 'verify', lang: body.lang });
  res.json({ ok: true });
});

router.post('/admin-invite', async (req, res) => {
  const body = z.object({ token: z.string().min(20).max(200), password: newPassword }).parse(req.body);
  const { rows } = await systemQuery(
    `UPDATE platform_admins SET password_hash = $2, invite_hash = NULL, invite_expires_at = NULL
      WHERE invite_hash = $1 AND invite_expires_at > now() RETURNING id`, [sha256(body.token), await bcrypt.hash(body.password, 10)]);
  if (!rows[0]) throw new HttpError(400, 'Reset link is invalid or expired');
  res.json({ ok: true });
});

router.post('/reset', async (req, res) => {
  const body = z.object({ token: z.string().min(20).max(200), password: newPassword }).parse(req.body);
  const { rows } = await systemQuery(
    `UPDATE password_resets SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`, [sha256(body.token)]);
  if (!rows[0]) throw new HttpError(400, 'Reset link is invalid or expired');
  const who = (await systemQuery("UPDATE users SET password_hash = $2, invite_pending = false, sessions_valid_from = date_trunc('second', now()) WHERE id = $1 RETURNING id, tenant_id, name, email", [rows[0].user_id, await bcrypt.hash(body.password, 10)])).rows[0];
  if (who) logEvent(who.tenant_id, 'password_reset', { user: who, ip: req.ip });
  await systemQuery('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [rows[0].user_id]);
  res.json({ ok: true });
});

export default router;
