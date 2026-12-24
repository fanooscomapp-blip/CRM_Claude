import { systemQuery } from '../db/index.js';

// The company log the platform admins read. Never throws and never holds a request up.
export const logEvent = (tenantId, kind, { user, detail, ip } = {}) => systemQuery(
  'INSERT INTO tenant_events (tenant_id, kind, user_id, actor, detail, ip) VALUES ($1,$2,$3,$4,$5,$6)',
  [tenantId, kind, user?.id || null, user ? `${user.name || ''}${user.email ? ` <${user.email}>` : ''}`.trim() || null : null,
    detail && Object.keys(detail).length ? JSON.stringify(detail) : null, ip || null]).catch((err) => console.warn(`company log failed: ${err.message}`));

// What a company's people do that the platform wants to know about. Each rule names the request and what to keep of it:
// only the listed fields are stored, so a token or a password in a request can never end up in the log.
const RULES = [
  ['PUT', /^\/whatsapp\/connection$/, 'whatsapp_connected', () => ({ how: 'manual' })],
  ['POST', /^\/whatsapp\/embedded-signup$/, 'whatsapp_connected', (b) => ({ how: 'meta', app: b.coexistence === true || undefined })],
  ['DELETE', /^\/whatsapp\/connection$/, 'whatsapp_disconnected'],
  ['POST', /^\/meta\/connect$/, 'meta_connected'],
  ['DELETE', /^\/meta\/pages\/[^/]+$/, 'meta_page_removed'],
  ['PUT', /^\/settings\/email-intake$/, 'email_intake', (b) => ({ enabled: b.enabled === true })],
  ['PUT', /^\/settings\/ai$/, 'ai_saved'],
  ['POST', /^\/api-keys$/, 'api_key_created', (b) => ({ name: String(b.name || '').slice(0, 80) })],
  ['POST', /^\/users$/, 'user_added', (b) => ({ name: String(b.name || '').slice(0, 80), email: String(b.email || '').slice(0, 120) })],
  ['POST', /^\/subscription\/orders\/[^/]+\/submit$/, 'payment_submitted'],
  ['POST', /^\/subscription\/request$/, 'plan_requested'],
];

export function companyLog(req, res, next) {
  const rule = RULES.find(([m, re]) => m === req.method && re.test(req.path));
  if (!rule) return next();
  const body = req.body || {};
  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.user?.tenant_id) return;
    logEvent(req.user.tenant_id, rule[2], { user: req.user, ip: req.ip, detail: rule[3]?.(body) });
  });
  next();
}
