import jwt from 'jsonwebtoken';
import { config } from '../lib/config.js';
import { HttpError } from '../lib/errors.js';
import { withTenant } from '../db/index.js';

export const signToken = (user) =>
  jwt.sign({ sub: user.id, tid: user.tenant_id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

// Verifies the token, then reloads the user inside their tenant so role changes and
// deactivation apply immediately. Attaches req.user and req.db (tenant-scoped runner).
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'Unauthorized');
  let claims;
  try { claims = jwt.verify(header.slice(7), config.jwtSecret); } catch { throw new HttpError(401, 'Unauthorized'); }
  const user = await withTenant(claims.tid, async (q) => {
    const { rows } = await q(
      `SELECT u.id, u.tenant_id, u.name, u.email, u.is_active, r.id AS role_id, r.name AS role_name, r.permissions,
              t.name AS tenant_name, t.is_active AS tenant_active
         FROM users u JOIN roles r ON r.id = u.role_id JOIN tenants t ON t.id = u.tenant_id
        WHERE u.id = $1`, [claims.sub]);
    return rows[0];
  });
  if (!user || !user.is_active || !user.tenant_active) throw new HttpError(401, 'Unauthorized');
  req.user = user;
  req.can = (p) => user.permissions.includes(p);
  req.db = (fn) => withTenant(user.tenant_id, fn);
  next();
}

export const requirePermission = (perm) => (req, _res, next) => {
  if (!req.can(perm)) throw new HttpError(403, 'Forbidden');
  next();
};
