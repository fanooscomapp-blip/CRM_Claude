import jwt from 'jsonwebtoken';
import { config } from '../lib/config.js';
import { HttpError } from '../lib/errors.js';
import { withTenant, systemQuery } from '../db/index.js';
import { tenantPlan } from '../lib/limits.js';
import { PERMISSIONS } from '../lib/permissions.js';

// remember = the person ticked "remember me" at sign-in: the session lasts weeks instead of hours.
export const signToken = (user, remember = false) =>
  jwt.sign({ sub: user.id, tid: user.tenant_id }, config.jwtSecret, { expiresIn: remember ? config.jwtRememberIn : config.jwtExpiresIn });

export const signPlatformToken = (admin) =>
  jwt.sign({ sub: admin.id, pa: true }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

// Between the password and the code of a two-step sign-in: proves the password was right, and opens nothing by itself.
export const signMfaTicket = (admin) => jwt.sign({ sub: admin.id, mfa: true }, config.jwtSecret, { expiresIn: '5m' });
export const readMfaTicket = (ticket) => { try { const c = jwt.verify(String(ticket || ''), config.jwtSecret); return c.mfa === true && !c.pa ? c : null; } catch { return null; } };

const readClaims = (req) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'Unauthorized');
  try { return jwt.verify(header.slice(7), config.jwtSecret); } catch { throw new HttpError(401, 'Unauthorized'); }
};

// Tenant users. Reloads the user inside their tenant on every request so role changes,
// deactivation and company suspension apply immediately. Attaches req.user and req.db.
export async function requireAuth(req, _res, next) {
  const claims = readClaims(req);
  if (claims.pa || !claims.tid) throw new HttpError(401, 'Unauthorized');
  const user = await withTenant(claims.tid, async (q) => {
    const { rows } = await q(
      `SELECT u.id, u.tenant_id, u.name, u.email, u.is_active, u.sessions_valid_from, r.id AS role_id, r.name AS role_name, r.permissions, r.is_system, r.scope AS role_scope,
              t.name AS tenant_name, t.status AS tenant_status, t.trial_ends_at, t.paid_until, t.week_start,
              (t.paid_until IS NOT NULL OR t.trial_ends_at IS NOT NULL) AND COALESCE(t.paid_until >= CURRENT_DATE, false) = false
                AND COALESCE(t.trial_ends_at > now(), false) = false AS subscription_expired
         FROM users u JOIN roles r ON r.id = u.role_id JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id = $1`, [claims.sub]);
    if (rows[0]) rows[0].plan = await tenantPlan(q);
    // The built-in Admin role always holds every permission, including ones added in later versions.
    if (rows[0]?.is_system) rows[0].permissions = PERMISSIONS;
    if (rows[0]) {
      const u = rows[0];
      u.scope = u.is_system ? 'all' : u.role_scope;
      // Whose records this user may see: null = everyone; otherwise an explicit list of user ids.
      if (u.scope === 'all') u.scope_ids = null;
      else if (u.scope === 'own') u.scope_ids = [u.id];
      else {
        // Self plus everyone below in the reporting tree. UNION (not UNION ALL) also makes a bad loop harmless.
        u.scope_ids = (await q(
          `WITH RECURSIVE team AS (SELECT id FROM users WHERE id = $1
             UNION SELECT s.id FROM users s JOIN team ON s.manager_id = team.id)
           SELECT id FROM team`, [u.id])).rows.map((r) => r.id);
      }
    }
    return rows[0];
  });
  if (!user || !user.is_active || user.tenant_status !== 'active') throw new HttpError(401, 'Unauthorized');
  // A session that began before the password was last changed or reset is over.
  if (user.sessions_valid_from && claims.iat < Math.floor(new Date(user.sessions_valid_from).getTime() / 1000)) throw new HttpError(401, 'Unauthorized');
  req.remembered = claims.exp - claims.iat > 24 * 3600; // a long "remember me" session stays long when it is renewed
  // The trial ran out or the paid period ended: the session stays valid so the person sees why, but nothing else opens.
  if (user.subscription_expired && !req.allowExpired) throw new HttpError(402, 'Subscription expired');
  // When the company was last active, for the platform's usage view (at most one write per ten minutes).
  systemQuery("UPDATE tenants SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '10 minutes')", [user.tenant_id]).catch(() => {});
  req.user = user;
  req.can = (p) => user.permissions.includes(p);
  req.scopeIds = user.scope_ids;
  // Assigning work is limited to the people this user can see.
  req.assertAssignable = (userId) => { if (userId && req.scopeIds && !req.scopeIds.includes(userId)) throw new HttpError(403, 'You can only assign within your team'); };
  // Whoever manages the integrations sees every WhatsApp number; others only the numbers they work.
  req.db = (fn) => withTenant(user.tenant_id, fn, { user_id: user.id, wa_all: req.can('integrations.manage') });
  next();
}

// The few routes an expired company may still use (its own subscription page).
export const requireAuthEvenExpired = (req, res, next) => { req.allowExpired = true; return requireAuth(req, res, next); };

// Platform (super) admins: manage companies and plans across all tenants.
export async function requirePlatform(req, _res, next) {
  const claims = readClaims(req);
  if (!claims.pa || claims.mfa) throw new HttpError(403, 'Forbidden');
  const { rows } = await systemQuery('SELECT id, name, email FROM platform_admins WHERE id = $1', [claims.sub]);
  if (!rows[0]) throw new HttpError(401, 'Unauthorized');
  req.admin = rows[0];
  next();
}

// Either kind of session (used by /auth/me).
export async function requireAnySession(req, res, next) {
  const claims = readClaims(req);
  return claims.pa ? requirePlatform(req, res, next) : requireAuth(req, res, next);
}

export const requirePermission = (perm) => (req, _res, next) => {
  if (!req.can(perm)) throw new HttpError(403, 'Forbidden');
  next();
};
