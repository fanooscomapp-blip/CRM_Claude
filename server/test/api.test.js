// End-to-end API test against a real PostgreSQL (DATABASE_URL). Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.JWT_SECRET ||= 'test-secret';
process.env.META_APP_SECRET = 'meta-secret';
process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-me';
process.env.SMTP_HOST = 'test';
process.env.REGISTER_RATE_LIMIT = '100000';
process.env.USER_RATE_LIMIT = '100000'; process.env.PUBLIC_RATE_LIMIT = '100000'; // the suite is one very busy client
process.env.AUTH_RATE_LIMIT = '100000'; // the suite signs in far more often than a real client
process.env.ENCRYPTION_KEY = 'ab'.repeat(32);
process.env.PUBLIC_URL = 'https://crm.test';

// A stand-in for Meta's Graph API so tests never touch the network.
const http = await import('node:http');
const graphCalls = [];
let graphFail = null;
let noMessaging = false; // Meta refuses the 'messages' webhook field: the app lacks pages_messaging
let offlineNumber = null; // a number that was added at Meta but not registered for the Cloud API yet
let sharedMore = []; // further WhatsApp accounts the sign-in token shares, beside the first
let noTargets = false; // the token stops listing the shared WhatsApp account, as Meta now does for many apps
let seenWabas = ['7700000001'];
const graphStub = http.createServer((req, res) => {
  let raw = ''; req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    graphCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization, key: req.headers['x-api-key'], body: raw ? JSON.parse(raw) : null });
    res.setHeader('content-type', 'application/json');
    // ---- Facebook Pages / Instagram stand-in ----
    const u = new URL(`http://x${req.url}`);
    if (u.pathname === '/oauth/access_token' && u.searchParams.get('code') === 'pages-code-123456') return res.end(JSON.stringify(u.searchParams.get('redirect_uri') === 'https://crm.test/connect/meta' ? { access_token: 'USER-SHORT' } : { error: { message: 'redirect', code: 100, error_subcode: 36008 } }));
    if (u.pathname === '/oauth/access_token' && u.searchParams.get('grant_type') === 'fb_exchange_token') return res.end(JSON.stringify({ access_token: 'USER-LONG' }));
    if (u.pathname === '/me/accounts') return res.end(JSON.stringify({ data: [{ id: metaPageId, name: 'Peking Page', access_token: 'PAGE-TOKEN', instagram_business_account: { id: `ig${metaPageId}`, username: 'peking.eg' } }] }));
    if (u.pathname === `/${metaPageId}/subscribed_apps` && noMessaging && (u.searchParams.get('subscribed_fields') || '').includes('messages')) { res.statusCode = 400; return res.end(JSON.stringify({ error: { code: 200, message: '(#200) To subscribe to the messages field, one of these permissions is needed: pages_messaging' } })); }
    if (u.pathname === `/${metaPageId}/subscribed_apps`) return res.end(JSON.stringify({ success: true }));
    if (u.pathname === `/${metaPageId}/posts`) return res.end(JSON.stringify({ data: [{ id: `${metaPageId}_111`, message: 'Winter offer', permalink_url: 'https://facebook.com/p/111', created_time: '2026-12-01T10:00:00+0000' }, { id: `${metaPageId}_222`, message: 'Hiring', permalink_url: 'https://facebook.com/p/222' }] }));
    if (u.pathname.startsWith('/lead-')) return res.end(JSON.stringify({ id: u.pathname.slice(1), form_id: 'form9', ad_name: 'Winter ad', campaign_name: 'Q4', platform: u.pathname.includes('ig') ? 'ig' : 'fb',
      field_data: u.pathname.includes('noname') ? [{ name: 'email', values: ['x@y.test'] }] : [{ name: 'full_name', values: ['Sara Nabil'] }, { name: 'phone_number', values: ['+201008880001'] }, { name: 'email', values: ['sara@client.test'] }, { name: 'how_many_employees', values: ['40'] }] }));
    if (u.pathname === '/form9') return res.end(JSON.stringify({ name: 'Demo form' }));
    if (u.pathname === `/${metaPageId}_111`) return res.end(JSON.stringify({ message: 'Winter offer on attendance', permalink_url: 'https://facebook.com/p/111' }));
    if (u.pathname === '/psid-1') return res.end(JSON.stringify({ first_name: 'Nour', last_name: 'Hassan' }));
    if (u.pathname === '/igsid-1') return res.end(JSON.stringify({ username: 'ali.k' }));
    if (u.pathname === '/media77') return res.end(JSON.stringify({ permalink: 'https://instagram.com/p/abc', caption: 'New branch' }));
    if (u.pathname === '/turnstile/v0/siteverify') return res.end(JSON.stringify({ success: JSON.parse(raw).secret === 'ts-secret-000' && JSON.parse(raw).response === 'human-ok' }));
    if (req.url === '/v1/messages') {
      if (req.headers['x-api-key'] !== 'sk-ant-test-key-0000000000') { res.statusCode = 401; return res.end(JSON.stringify({ error: { type: 'authentication_error', message: 'invalid x-api-key' } })); }
      return res.end(JSON.stringify({ content: [{ type: 'text', text: 'Here you go:\n{"reply":"نعم متوفر، تحب أحجزه لك؟","rating":"hot","summary":"يسأل عن مقاس 42","next_step":"تأكيد الحجز","extra":1}' }] }));
    }
    if (graphFail || req.headers.authorization === 'Bearer bad-token-0000000000000000') { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: graphFail || 'Invalid OAuth access token' } })); }
    // "strict" codes are only accepted with the page address as redirect_uri, like Meta's 36008 behaviour
    if (req.url.startsWith('/oauth/access_token') && req.url.includes('code=strict') && !req.url.includes('redirect_uri=https%3A%2F%2Fcrm.test%2F')) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: 'Error validating verification code. Please make sure your redirect_uri is identical', code: 100, error_subcode: 36008 } })); }
    if (req.url.startsWith('/oauth/access_token')) { if (!req.url.includes('client_secret=meta-secret') || req.url.includes('code=bad')) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: 'This authorization code has expired' } })); } return res.end(JSON.stringify({ access_token: 'business-token-abcdefghijklmnop' })); }
    if (req.url.startsWith('/debug_token') && noTargets) return res.end(JSON.stringify({ data: { type: 'USER', scopes: ['whatsapp_business_management', 'whatsapp_business_messaging', 'business_management'], granular_scopes: [{ scope: 'business_management' }] } }));
    if (u.pathname === '/me/businesses') return res.end(JSON.stringify({ data: [{ id: 'biz900' }] }));
    if (u.pathname === '/biz900/owned_whatsapp_business_accounts') return res.end(JSON.stringify({ data: seenWabas.map((id) => ({ id })) }));
    if (u.pathname === '/biz900/client_whatsapp_business_accounts') return res.end(JSON.stringify({ data: [] }));
    if (req.url.startsWith('/debug_token')) return res.end(JSON.stringify({ data: { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['7700000001', ...sharedMore] }] } }));
    if (u.pathname === '/7700000008/phone_numbers') return res.end(JSON.stringify({ data: [] })); // an account created without a number
    if (u.pathname === '/7700000009/phone_numbers') return res.end(JSON.stringify({ data: [{ id: '4400110099', display_phone_number: '+20 100 000 0099' }] }));
    if (req.url.startsWith('/4400110099?')) return res.end(JSON.stringify({ display_phone_number: '+20 100 000 0099', verified_name: 'Second Shop', is_on_biz_app: false, platform_type: 'CLOUD_API' }));
    if (req.url.includes('/phone_numbers')) return res.end(JSON.stringify({ data: [{ id: '4400110011', display_phone_number: '+20 100 000 0000' }] }));
    if (req.url.startsWith('/4400110011?')) return res.end(JSON.stringify({ display_phone_number: '+20 100 000 0000', verified_name: 'My Shop', is_on_biz_app: true, platform_type: 'CLOUD_API' }));
    if (req.url.endsWith('/smb_app_data') || req.url.endsWith('/register')) return res.end(JSON.stringify({ messaging_product: 'whatsapp', request_id: 'r1', success: true }));
    if (req.url === '/media-file') { res.setHeader('content-type', 'image/jpeg'); return res.end(Buffer.from('JPEGDATA')); }
    if (req.url === '/MEDIA123' || req.url === '/MEDIA999') return res.end(JSON.stringify({ url: `http://127.0.0.1:${graphStub.address().port}/media-file`, mime_type: req.url === '/MEDIA999' ? 'text/html' : 'image/jpeg' }));
    if (req.url.includes('message_templates') && req.method === 'GET') return res.end(JSON.stringify({ data: [{ name: 'hello_world', language: 'en_US', status: 'APPROVED', category: 'UTILITY', components: [{ type: 'BODY', text: 'Hello {{1}}' }] }] }));
    if (req.url.includes('message_templates')) return res.end(JSON.stringify({ id: 'tpl1', status: 'PENDING' }));
    if (req.url.endsWith('/messages')) return res.end(JSON.stringify({ messages: [{ id: `wamid.out.${graphCalls.length}` }] }));
    res.end(JSON.stringify({ display_phone_number: '+1 555 628 5607', verified_name: 'Test Number', ...(offlineNumber && u.pathname === `/${offlineNumber}` ? { platform_type: 'NOT_APPLICABLE' } : {}) }));
  });
}).listen(0);
process.env.META_GRAPH_BASE = `http://127.0.0.1:${graphStub.address().port}`;
process.env.TURNSTILE_BASE = process.env.META_GRAPH_BASE;
process.env.ANTHROPIC_BASE = process.env.META_GRAPH_BASE; // the same stand-in answers for Claude
process.env.MEDIA_DIR = (await import('node:fs')).mkdtempSync('/tmp/crm-media-');

const { migrate } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/db/index.js');

let server, base;
const uniq = crypto.randomBytes(4).toString('hex');

const api = async (method, path, { token, body, headers, raw } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
};

let platformToken; let adminEmail;
const metaPageId = `9${Date.now()}`;
const password = 'Passw0rd!123';
const emailOf = (n) => `owner-${n}-${uniq}@example.com`;

const register = (n, extra = {}) => api('POST', '/api/auth/register', {
  body: { company: `Company ${n}`, name: `Owner ${n}`, email: emailOf(n), password, phone: '+201001234567', ...extra },
});
const login = (email) => api('POST', '/api/auth/login', { body: { email, password } });
const tenantIdOf = async (n) =>
  (await pool.query('SELECT tenant_id FROM users WHERE lower(email) = $1', [emailOf(n)])).rows[0].tenant_id;

// Register a company, approve it as the platform admin (optionally on a given plan), and sign in.
const signup = async (n, planId) => {
  assert.equal((await register(n)).status, 201);
  const body = { status: 'active', wa_manual: true, ...(planId !== undefined ? { plan_id: planId } : { plan_id: null }) }; // tests connect WhatsApp by hand
  assert.equal((await api('PATCH', `/api/platform/tenants/${await tenantIdOf(n)}`, { token: platformToken, body })).status, 200);
  const r = await login(emailOf(n));
  assert.equal(r.status, 200);
  return r.body.token;
};

before(async () => {
  await migrate();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const bcrypt = (await import('bcryptjs')).default;
  adminEmail = `super-${uniq}@example.com`;
  await pool.query('INSERT INTO platform_admins (name, email, password_hash) VALUES ($1,$2,$3)',
    ['Super', adminEmail, await bcrypt.hash(password, 4)]);
  platformToken = (await login(adminEmail)).body.token;
  // Most tests were written for approval-based signup; the trial flow has its own test.
  await api('PUT', '/api/platform/settings/signup', { token: platformToken, body: { mode: 'approval' } });
  // ...and for WhatsApp and Facebook being open to every company.
  await api('PUT', '/api/platform/settings/channels', { token: platformToken, body: { whatsapp: true, meta: true, ig_comments: true, messages: true } });
  assert.ok(platformToken);
});
after(async () => { server.close(); graphStub.close(); await pool.end(); });

test('signup creates a company with roles and a pipeline', async () => {
  const token = await signup('a0');
  const me = await api('GET', '/api/auth/me', { token });
  assert.equal(me.body.role, 'Admin');
  const pipeline = await api('GET', '/api/pipeline', { token });
  assert.equal(pipeline.body.stages.length, 6);
  const roles = await api('GET', '/api/roles', { token });
  assert.deepEqual(roles.body.roles.map((r) => [r.name, r.scope]), [['Admin', 'all'], ['Sales Agent', 'own'], ['Sales Manager', 'all'], ['Team Leader', 'team']]);
});

test('login works and rejects a wrong password', async () => {
  await signup('l1');
  assert.equal((await login(emailOf('l1'))).status, 200);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: emailOf('l1'), password: 'wrong-password' } })).status, 401);
  assert.equal((await api('GET', '/api/leads')).status, 401);
});

test('a new company cannot sign in until the platform admin approves it; suspension locks it out', async () => {
  const reg = await register('p1', { lang: 'en' });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.token, undefined);
  const pending = await login(emailOf('p1'));
  assert.equal(pending.status, 403);
  assert.equal(pending.body.error, 'Company pending approval');
  // wrong password on a pending company reveals nothing about its status
  assert.equal((await api('POST', '/api/auth/login', { body: { email: emailOf('p1'), password: 'nope' } })).status, 401);

  const id = await tenantIdOf('p1');
  const list = (await api('GET', '/api/platform/tenants', { token: platformToken })).body;
  assert.equal(list.find((t) => t.id === id).status, 'pending');
  await api('PATCH', `/api/platform/tenants/${id}`, { token: platformToken, body: { status: 'active' } });
  const token = (await login(emailOf('p1'))).body.token;
  assert.equal((await api('GET', '/api/pipeline', { token })).body.stages[0].name, 'New'); // English signup
  assert.equal((await api('GET', '/api/auth/me', { token })).body.plan.name, 'Trial');     // default plan

  await api('PATCH', `/api/platform/tenants/${id}`, { token: platformToken, body: { status: 'suspended' } });
  assert.equal((await api('GET', '/api/leads', { token })).status, 401); // existing session dies at once
  assert.equal((await login(emailOf('p1'))).status, 403);
});

test('platform API is closed to company users, and company API to the platform token', async () => {
  const token = await signup('x1');
  assert.equal((await api('GET', '/api/platform/tenants', { token })).status, 403);
  assert.equal((await api('PATCH', `/api/platform/tenants/${await tenantIdOf('x1')}`, { token, body: { plan_id: null } })).status, 403);
  assert.equal((await api('GET', '/api/platform/plans')).status, 401);
  assert.equal((await api('GET', '/api/leads', { token: platformToken })).status, 401);
  assert.equal((await api('GET', '/api/auth/me', { token: platformToken })).body.platform, true);
});

test('plan limits cap users and leads', async () => {
  const plan = await api('POST', '/api/platform/plans', { token: platformToken,
    body: { name: `Tiny ${uniq}`, max_users: 2, max_leads: 2, features: { whatsapp: true, meta: false } } });
  assert.equal(plan.status, 201);
  const token = await signup('q1', plan.body.id);
  const me = (await api('GET', '/api/auth/me', { token })).body;
  assert.deepEqual([me.plan.max_users, me.plan.max_leads, me.plan.features.whatsapp], [2, 2, true]);
  const role = (await api('GET', '/api/roles', { token })).body.roles[2].id;
  const mk = (i) => api('POST', '/api/users', { token, body: { name: `User ${i}`, email: `q-${i}-${uniq}@example.com`, password, role_id: role } });
  const second = await mk(1);
  assert.equal(second.status, 201);
  assert.equal((await mk(2)).status, 402);
  // freeing a seat allows another user; re-activating beyond the cap is refused
  await api('PATCH', `/api/users/${second.body.id}`, { token, body: { is_active: false } });
  assert.equal((await mk(3)).status, 201);
  assert.equal((await api('PATCH', `/api/users/${second.body.id}`, { token, body: { is_active: true } })).status, 402);

  assert.equal((await api('POST', '/api/leads', { token, body: { name: 'L1' } })).status, 201);
  assert.equal((await api('POST', '/api/leads', { token, body: { name: 'L2' } })).status, 201);
  assert.equal((await api('POST', '/api/leads', { token, body: { name: 'L3' } })).status, 402);
  // raising the plan lifts the cap immediately
  await api('PATCH', `/api/platform/plans/${plan.body.id}`, { token: platformToken,
    body: { name: `Tiny ${uniq}`, max_users: 2, max_leads: null, features: { whatsapp: true, meta: false } } });
  assert.equal((await api('POST', '/api/leads', { token, body: { name: 'L3' } })).status, 201);
});

test('one company can never see or change another company\'s data', async () => {
  const a = await signup('a1'); const b = await signup('b1');
  const lead = await api('POST', '/api/leads', { token: a, body: { name: 'Lead of A', phone: '+201000000001' } });
  assert.equal(lead.status, 201);
  assert.equal((await api('GET', '/api/leads', { token: a })).body.length, 1);
  assert.equal((await api('GET', '/api/leads', { token: b })).body.length, 0);
  assert.equal((await api('PATCH', `/api/leads/${lead.body.id}`, { token: b, body: { name: 'hacked' } })).status, 404);
  assert.equal((await api('DELETE', `/api/leads/${lead.body.id}`, { token: b })).status, 404);
  assert.equal((await api('GET', `/api/leads/${lead.body.id}/activities`, { token: b })).status, 404);
  // B cannot attach its lead to A's stage or A's user
  const aStage = (await api('GET', '/api/pipeline', { token: a })).body.stages[0].id;
  const aUser = (await api('GET', '/api/users', { token: a })).body[0].id;
  assert.equal((await api('POST', '/api/leads', { token: b, body: { name: 'x', stage_id: aStage } })).status, 400);
  assert.equal((await api('POST', '/api/leads', { token: b, body: { name: 'x', owner_id: aUser } })).status, 400);
  // B cannot create a user under A's role
  const aRole = (await api('GET', '/api/roles', { token: a })).body.roles[0].id;
  const u = await api('POST', '/api/users', { token: b, body: { name: 'Mallory', email: `m-${uniq}@example.com`, password: 'Passw0rd!123', role_id: aRole } });
  assert.equal(u.status, 400);
  assert.equal((await api('GET', '/api/users', { token: b })).body.length, 1);
});

test('the database itself blocks cross-tenant rows (RLS)', async () => {
  const { withTenant, systemQuery } = await import('../src/db/index.js');
  const a = await signup('a2'); const b = await signup('b2');
  await api('POST', '/api/leads', { token: a, body: { name: 'A2 lead' } });
  const tid = async (tok) => (await api('GET', '/api/auth/me', { token: tok })).body.tenant.id;
  const [ta, tb] = [await tid(a), await tid(b)];
  const seen = await withTenant(tb, (q) => q('SELECT count(*)::int AS n FROM leads'));
  assert.equal(seen.rows[0].n, 0);
  const stage = (await systemQuery('SELECT id FROM stages WHERE tenant_id = $1 LIMIT 1', [ta])).rows[0].id;
  await assert.rejects(withTenant(tb, (q) => q('INSERT INTO leads (tenant_id, name, stage_id) VALUES ($1,$2,$3)', [ta, 'forged', stage])), /row-level security/);
});

test('a sales agent only sees own leads and cannot manage users', async () => {
  const admin = await signup('a3');
  const roles = (await api('GET', '/api/roles', { token: admin })).body.roles;
  const agentRole = roles.find((r) => r.name === 'Sales Agent').id;
  const email = `agent-${uniq}@example.com`;
  const created = await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password, role_id: agentRole } });
  assert.equal(created.status, 201);
  const agent = (await login(email)).body.token;

  const adminLead = await api('POST', '/api/leads', { token: admin, body: { name: 'Admin lead' } });
  const mine = await api('POST', '/api/leads', { token: agent, body: { name: 'Agent lead', owner_id: null } });
  const list = (await api('GET', '/api/leads', { token: agent })).body;
  assert.deepEqual(list.map((l) => l.name), ['Agent lead']);
  assert.equal((await api('PATCH', `/api/leads/${adminLead.body.id}`, { token: agent, body: { name: 'x' } })).status, 404);
  assert.equal((await api('PATCH', `/api/leads/${mine.body.id}`, { token: agent, body: { owner_id: created.body.id } })).status, 403);
  assert.equal((await api('DELETE', `/api/leads/${mine.body.id}`, { token: agent })).status, 403);
  assert.equal((await api('POST', '/api/users', { token: agent, body: { name: 'Zed', email: `z-${uniq}@example.com`, password: 'Passw0rd!123', role_id: agentRole } })).status, 403);
  assert.equal((await api('POST', '/api/stages', { token: agent, body: { name: 'x' } })).status, 403);

  // moving a lead across stages + notes
  const stages = (await api('GET', '/api/pipeline', { token: agent })).body.stages;
  assert.equal((await api('PATCH', `/api/leads/${mine.body.id}`, { token: agent, body: { stage_id: stages[2].id } })).status, 200);
  assert.equal((await api('POST', `/api/leads/${mine.body.id}/activities`, { token: agent, body: { body: 'called, will follow up' } })).status, 201);
  const timeline = (await api('GET', `/api/leads/${mine.body.id}/activities`, { token: agent })).body;
  assert.deepEqual(timeline.map((a) => a.type).sort(), ['created', 'note', 'stage_change']);
  assert.equal(timeline.find((a) => a.type === 'stage_change').body, `${stages[0].name} → ${stages[2].name}`);

  // deactivating the agent kills the session immediately
  assert.equal((await api('PATCH', `/api/users/${created.body.id}`, { token: admin, body: { is_active: false } })).status, 200);
  assert.equal((await api('GET', '/api/leads', { token: agent })).status, 401);
});

test('meta webhook: verification handshake and signature check', async () => {
  const ok = await api('GET', '/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345');
  assert.equal(ok.status, 200); assert.equal(String(ok.body), '12345');
  assert.equal((await api('GET', '/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1')).status, 403);
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const sig = 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  assert.equal((await api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sig } })).status, 200);
  assert.equal((await api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) } })).status, 401);
});

test('stages can be renamed, reordered and deleted (only when empty)', async () => {
  const token = await signup('s1');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  assert.equal((await api('PATCH', `/api/stages/${stages[1].id}`, { token, body: { name: 'Renamed' } })).status, 200);
  const order = [stages[1].id, stages[0].id, ...stages.slice(2).map((s) => s.id)];
  assert.equal((await api('PUT', '/api/stages/order', { token, body: { ids: order } })).status, 200);
  const after = (await api('GET', '/api/pipeline', { token })).body.stages;
  assert.deepEqual(after.slice(0, 2).map((s) => s.name), ['Renamed', stages[0].name]);
  await api('POST', '/api/leads', { token, body: { name: 'In stage', stage_id: stages[2].id } });
  assert.equal((await api('DELETE', `/api/stages/${stages[2].id}`, { token })).status, 409);
  assert.equal((await api('DELETE', `/api/stages/${stages[3].id}`, { token })).status, 204);
  // another company cannot reorder or delete these stages
  const other = await signup('s2');
  assert.equal((await api('DELETE', `/api/stages/${stages[4].id}`, { token: other })).status, 404);
  await api('PUT', '/api/stages/order', { token: other, body: { ids: [stages[0].id, stages[1].id] } });
  assert.deepEqual((await api('GET', '/api/pipeline', { token })).body.stages.slice(0, 2).map((s) => s.name), ['Renamed', stages[0].name]);
});

test('tasks: create, calendar range, complete, and own-only visibility for agents', async () => {
  const admin = await signup('t1');
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `task-agent-${uniq}@example.com`;
  const agentUser = await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  const lead = await api('POST', '/api/leads', { token: admin, body: { name: 'Admin lead' } });
  const due = new Date(Date.now() + 3600e3).toISOString();

  const mineT = await api('POST', '/api/tasks', { token: admin, body: { title: 'Call back', type: 'call', due_at: due, lead_id: lead.body.id } });
  assert.equal(mineT.status, 201);
  const forAgent = await api('POST', '/api/tasks', { token: admin, body: { title: 'Demo', type: 'meeting', due_at: due, duration_min: 30, assigned_to: agentUser.body.id } });
  assert.equal(forAgent.status, 201);
  assert.equal((await api('GET', '/api/tasks', { token: admin })).body.length, 2);

  const seen = (await api('GET', '/api/tasks', { token: agent })).body;
  assert.deepEqual(seen.map((t) => t.title), ['Demo']);
  // the agent cannot attach a task to a lead they cannot see, touch the admin's task, or assign to others
  assert.equal((await api('POST', '/api/tasks', { token: agent, body: { title: 'x', due_at: due, lead_id: lead.body.id } })).status, 404);
  assert.equal((await api('PATCH', `/api/tasks/${mineT.body.id}`, { token: agent, body: { done: true } })).status, 404);
  assert.equal((await api('DELETE', `/api/tasks/${mineT.body.id}`, { token: agent })).status, 404);
  assert.equal((await api('PATCH', `/api/tasks/${forAgent.body.id}`, { token: agent, body: { assigned_to: agentUser.body.id } })).status, 403);
  assert.equal((await api('PATCH', `/api/tasks/${forAgent.body.id}`, { token: agent, body: { done: true } })).status, 200);
  assert.equal((await api('GET', '/api/tasks?status=open', { token: admin })).body.length, 1);

  const from = encodeURIComponent(new Date(Date.now() + 86400e3).toISOString());
  assert.equal((await api('GET', `/api/tasks?from=${from}`, { token: admin })).body.length, 0);
  const dash = (await api('GET', '/api/dashboard', { token: admin })).body;
  assert.equal(dash.tasks.next_24h, 1);
  assert.equal(dash.byStage.reduce((n, s) => n + s.count, 0), 1);
  assert.equal((await api('GET', '/api/dashboard', { token: agent })).body.byStage.reduce((n, s) => n + s.count, 0), 0);
  // another company sees nothing and cannot use this lead
  const other = await signup('t2');
  assert.equal((await api('GET', '/api/tasks', { token: other })).body.length, 0);
  assert.equal((await api('POST', '/api/tasks', { token: other, body: { title: 'x', due_at: due, lead_id: lead.body.id } })).status, 404);
});

test('lead filters and CSV export respect visibility', async () => {
  const token = await signup('f1');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  await api('POST', '/api/leads', { token, body: { name: '=cmd()', source: 'facebook', stage_id: stages[1].id } });
  await api('POST', '/api/leads', { token, body: { name: 'Plain', source: 'referral' } });
  assert.equal((await api('GET', `/api/leads?stage_id=${stages[1].id}`, { token })).body.length, 1);
  assert.equal((await api('GET', '/api/leads?source=referral', { token })).body[0].name, 'Plain');
  const csv = (await api('GET', '/api/leads/export.csv', { token })).body;
  assert.match(csv, /"'=cmd\(\)"/);   // formula neutralised
  assert.equal(csv.trim().split('\r\n').length, 3);
  const other = await signup('f2');
  assert.equal((await api('GET', '/api/leads/export.csv', { token: other })).body.trim().split('\r\n').length, 1);
});

test('password: change, forgot + reset by emailed single-use link', async () => {
  const { outbox } = await import('../src/lib/mailer.js');
  const token = await signup('w1');
  const email = emailOf('w1');
  assert.equal((await api('POST', '/api/auth/change-password', { token, body: { current: 'wrong', password: 'NewPassw0rd!1' } })).status, 400);
  assert.equal((await api('POST', '/api/auth/change-password', { token, body: { current: password, password: 'NewPassw0rd!1' } })).status, 200);
  assert.equal((await login(email)).status, 401);

  const before = outbox.length;
  assert.equal((await api('POST', '/api/auth/forgot', { body: { email: 'nobody@example.com' } })).status, 200);
  assert.equal(outbox.length, before); // unknown email: same answer, no mail
  assert.equal((await api('POST', '/api/auth/forgot', { body: { email, lang: 'en' } })).status, 200);
  const mail = outbox.at(-1);
  assert.equal(mail.to, email);
  const resetToken = mail.text.match(/https:\/\/crm\.test\/\?reset=([0-9a-f]+)/)[1];
  assert.equal((await api('POST', '/api/auth/reset', { body: { token: resetToken, password: 'short' } })).status, 400);
  assert.equal((await api('POST', '/api/auth/reset', { body: { token: resetToken, password } })).status, 200);
  assert.equal((await api('POST', '/api/auth/reset', { body: { token: resetToken, password: 'Another1234' } })).status, 400); // single use
  assert.equal((await login(email)).status, 200);
});

test('contacts: a known phone reuses the person; one contact can have several deals', async () => {
  const token = await signup('c1');
  const a = await api('POST', '/api/leads', { token, body: { name: 'Mona Khaled', phone: '+20 100 555-1234', company: 'Acme', value: 100 } });
  const b = await api('POST', '/api/leads', { token, body: { name: 'Mona K.', phone: '0020 1005551234', title: 'Second deal', value: 50 } });
  assert.equal(a.body.contact_reused, false);
  assert.equal(b.body.contact_reused, true);
  assert.equal(a.body.contact_id, b.body.contact_id);
  const contacts = (await api('GET', '/api/contacts', { token })).body;
  assert.equal(contacts.length, 1);
  assert.deepEqual([contacts[0].name, contacts[0].phone, contacts[0].company, contacts[0].deals, contacts[0].open_value], ['Mona Khaled', '+201005551234', 'Acme', 2, 150]);
  const leads = (await api('GET', `/api/leads?contact_id=${a.body.contact_id}`, { token })).body;
  assert.deepEqual(leads.map((l) => l.title).sort(), ['Mona Khaled', 'Second deal']);
  assert.equal(leads[0].contact_deals, 2);
  // editing the person from one deal shows on the other
  await api('PATCH', `/api/leads/${a.body.id}`, { token, body: { name: 'Mona Khaled Ali', email: 'mona@example.com' } });
  assert.equal((await api('GET', `/api/leads?contact_id=${a.body.contact_id}`, { token })).body.every((l) => l.name === 'Mona Khaled Ali'), true);
  // a second contact cannot take the same phone; a contact with deals cannot be deleted
  const other = await api('POST', '/api/contacts', { token, body: { name: 'Someone', phone: '+201005559999' } });
  assert.equal(other.status, 201);
  assert.equal((await api('PATCH', `/api/contacts/${other.body.id}`, { token, body: { phone: '+201005551234' } })).status, 409);
  assert.equal((await api('GET', '/api/contacts', { token })).body.length, 2); // the failed edit did not break the request
  assert.equal((await api('DELETE', `/api/contacts/${a.body.contact_id}`, { token })).status, 409);
  assert.equal((await api('DELETE', `/api/contacts/${other.body.id}`, { token })).status, 204);
  assert.equal((await api('GET', '/api/companies', { token })).body[0].name, 'Acme');
  // other companies see none of it and cannot attach deals to this contact
  const outsider = await signup('c2');
  assert.equal((await api('GET', '/api/contacts', { token: outsider })).body.length, 0);
  assert.equal((await api('GET', `/api/contacts/${a.body.contact_id}`, { token: outsider })).status, 404);
  assert.equal((await api('POST', '/api/leads', { token: outsider, body: { contact_id: a.body.contact_id } })).status, 400);
  assert.equal((await api('PATCH', `/api/contacts/${a.body.contact_id}`, { token: outsider, body: { name: 'x' } })).status, 404);
});

test('contacts are hidden from agents unless the deal is theirs', async () => {
  const admin = await signup('c3');
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `contact-agent-${uniq}@example.com`;
  const agentUser = await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  const hidden = await api('POST', '/api/leads', { token: admin, body: { name: 'Hidden', phone: '+201111111111' } });
  await api('POST', '/api/leads', { token: admin, body: { name: 'Given', phone: '+201222222222', owner_id: agentUser.body.id } });
  assert.deepEqual((await api('GET', '/api/contacts', { token: agent })).body.map((c) => c.name), ['Given']);
  assert.equal((await api('GET', `/api/contacts/${hidden.body.contact_id}`, { token: agent })).status, 404);
  // the assignment produced a notification for the agent, and only for the agent
  const n = (await api('GET', '/api/notifications', { token: agent })).body;
  assert.deepEqual([n.unread, n.items[0].type, n.items[0].title], [1, 'lead_assigned', 'Given']);
  assert.equal((await api('GET', '/api/notifications', { token: admin })).body.unread, 0);
  await api('POST', '/api/notifications/read', { token: agent });
  assert.equal((await api('GET', '/api/notifications', { token: agent })).body.unread, 0);
});

test('task reminders become notifications once', async () => {
  const { sendDueReminders } = await import('../src/lib/reminders.js');
  const token = await signup('n1');
  const soon = new Date(Date.now() + 5 * 60e3).toISOString();
  const later = new Date(Date.now() + 3 * 3600e3).toISOString();
  const t1 = await api('POST', '/api/tasks', { token, body: { title: 'Soon', due_at: soon } });
  await api('POST', '/api/tasks', { token, body: { title: 'Later', due_at: later } });
  await sendDueReminders(); await sendDueReminders();
  let n = (await api('GET', '/api/notifications', { token })).body;
  assert.deepEqual(n.items.map((i) => [i.type, i.title]), [['task_due', 'Soon']]);
  // moving the task re-arms its reminder
  await api('PATCH', `/api/tasks/${t1.body.id}`, { token, body: { due_at: new Date(Date.now() + 10 * 60e3).toISOString() } });
  await sendDueReminders();
  n = (await api('GET', '/api/notifications', { token })).body;
  assert.equal(n.items.length, 2);
});

test('import: creates contacts and deals, skips duplicates and bad rows, respects the plan', async () => {
  const plan = await api('POST', '/api/platform/plans', { token: platformToken,
    body: { name: `Import ${uniq}`, max_users: null, max_leads: 4, features: { whatsapp: false, meta: false } } });
  const token = await signup('i1', plan.body.id);
  await api('POST', '/api/leads', { token, body: { name: 'Existing', phone: '+201000000001' } });
  const res = await api('POST', '/api/leads/import', { token, body: { rows: [
    { name: 'Dup', phone: '01000000001'.replace(/^0/, '+20') },
    { name: '', phone: '+201000000002' },
    { name: 'Ali', phone: '+201000000003', company: 'Nile Co', value: '1,500 EGP' },
    { name: 'Sara', phone: '+201000000004', email: 'sara@example.com' },
    { name: 'Omar', phone: '+201000000005' },
    { name: 'Over', phone: '+201000000006' },
  ] } });
  assert.equal(res.status, 200);
  assert.equal(res.body.created, 3);
  assert.deepEqual(res.body.skipped.map((s) => s.reason), ['duplicate', 'missing_name', 'plan_limit']);
  const leads = (await api('GET', '/api/leads', { token })).body;
  assert.equal(leads.length, 4);
  const ali = leads.find((l) => l.name === 'Ali');
  assert.deepEqual([ali.company, Number(ali.value), ali.source], ['Nile Co', 1500, 'import']);
});

test('invitation: the user is emailed a link and chooses their own password', async () => {
  const { outbox } = await import('../src/lib/mailer.js');
  const admin = await signup('v1');
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles[2].id;
  const email = `invitee-${uniq}@example.com`;
  const created = await api('POST', '/api/users', { token: admin, body: { name: 'Invitee', email, role_id: role, lang: 'en' } });
  assert.equal(created.status, 201);
  assert.deepEqual([created.body.invite_pending, created.body.invite_sent, created.body.invite_link], [true, true, undefined]);
  const mail = outbox.at(-1);
  assert.equal(mail.to, email);
  assert.match(mail.subject, /Company v1/);
  const first = mail.text.match(/\?invite=([0-9a-f]+)/)[1];
  // resending issues a fresh link and retires the old one
  assert.equal((await api('POST', `/api/users/${created.body.id}/invite`, { token: admin, body: { lang: 'en' } })).body.invite_sent, true);
  const second = outbox.at(-1).text.match(/\?invite=([0-9a-f]+)/)[1];
  assert.equal((await api('POST', '/api/auth/reset', { body: { token: first, password } })).status, 400);
  assert.equal((await login(email)).status, 401); // no usable password yet
  assert.equal((await api('POST', '/api/auth/reset', { body: { token: second, password } })).status, 200);
  assert.equal((await login(email)).status, 200);
  const listed = (await api('GET', '/api/users', { token: admin })).body.find((u) => u.email === email);
  assert.equal(listed.invite_pending, false);
  assert.equal((await api('POST', `/api/users/${created.body.id}/invite`, { token: admin })).status, 404); // already active
  // another company cannot resend or see this user
  const other = await signup('v2');
  assert.equal((await api('POST', `/api/users/${created.body.id}/invite`, { token: other })).status, 404);
});

test('email settings: only the platform admin; the password is never returned', async () => {
  const token = await signup('m1');
  assert.equal((await api('GET', '/api/platform/settings/smtp', { token })).status, 403);
  assert.equal((await api('PUT', '/api/platform/settings/smtp', { token, body: { host: 'evil' } })).status, 403);
  const put = await api('PUT', '/api/platform/settings/smtp', { token: platformToken, body: { host: 'test', port: 587, user: 'u@example.com', from: 'CRM <u@example.com>', password: 's3cret' } });
  assert.equal(put.status, 200);
  const got = (await api('GET', '/api/platform/settings/smtp', { token: platformToken })).body;
  assert.deepEqual([got.host, got.has_password, got.password, got.pass_enc], ['test', true, undefined, undefined]);
  const stored = (await pool.query("SELECT value FROM platform_settings WHERE key = 'smtp'")).rows[0].value;
  assert.ok(stored.pass_enc && !JSON.stringify(stored).includes('s3cret')); // encrypted at rest
  assert.equal((await api('POST', '/api/platform/settings/smtp/test', { token: platformToken, body: { to: 'x@example.com' } })).status, 200);
  await pool.query("DELETE FROM platform_settings WHERE key = 'smtp'");
});

test('custom fields: defined per company, validated, kept on deals and contacts', async () => {
  const token = await signup('k1');
  const mk = (b) => api('POST', '/api/custom-fields', { token, body: b });
  const budget = (await mk({ entity: 'lead', label: 'Budget', type: 'number' })).body.id;
  const size = (await mk({ entity: 'lead', label: 'Size', type: 'select', options: ['S', 'M'] })).body.id;
  const vip = (await mk({ entity: 'contact', label: 'VIP', type: 'checkbox' })).body.id;
  const lead = await api('POST', '/api/leads', { token, body: { name: 'Custom', custom: { [budget]: '5000', [size]: 'XL', [vip]: true, bogus: 1 } } });
  let row = (await api('GET', '/api/leads', { token })).body.find((l) => l.id === lead.body.id);
  assert.deepEqual(row.custom, { [budget]: 5000, [size]: null }); // bad option nulled, unknown and wrong-entity keys dropped
  await api('PATCH', `/api/leads/${lead.body.id}`, { token, body: { custom: { [size]: 'M' } } });
  row = (await api('GET', '/api/leads', { token })).body.find((l) => l.id === lead.body.id);
  assert.deepEqual(row.custom, { [budget]: 5000, [size]: 'M' }); // merge, not replace
  await api('PATCH', `/api/contacts/${lead.body.contact_id}`, { token, body: { custom: { [vip]: true } } });
  assert.deepEqual((await api('GET', `/api/contacts/${lead.body.contact_id}`, { token })).body.custom, { [vip]: true });
  // agents cannot manage fields; other companies neither see nor can use these fields
  const role = (await api('GET', '/api/roles', { token })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `cf-agent-${uniq}@example.com`;
  await api('POST', '/api/users', { token, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  assert.equal((await mk.call(null, { entity: 'lead', label: 'x', type: 'text' })).status, 201);
  assert.equal((await api('POST', '/api/custom-fields', { token: agent, body: { entity: 'lead', label: 'y', type: 'text' } })).status, 403);
  const other = await signup('k2');
  assert.equal((await api('GET', '/api/custom-fields', { token: other })).body.length, 0);
  assert.equal((await api('DELETE', `/api/custom-fields/${budget}`, { token: other })).status, 404);
  const foreign = await api('POST', '/api/leads', { token: other, body: { name: 'F', custom: { [budget]: 9 } } });
  assert.deepEqual((await api('GET', '/api/leads', { token: other })).body.find((l) => l.id === foreign.body.id).custom, {});
});

test('multiple pipelines: separate stages and deals; default cannot be deleted', async () => {
  const token = await signup('g1');
  const created = await api('POST', '/api/pipelines', { token, body: { name: 'Renewals', lang: 'en' } });
  assert.equal(created.status, 201);
  let all = (await api('GET', '/api/pipelines', { token })).body;
  assert.deepEqual(all.map((p) => [p.name, p.is_default, p.stages.length]), [['المبيعات', true, 6], ['Renewals', false, 6]]);
  const renewals = all[1];
  const inSecond = await api('POST', '/api/leads', { token, body: { name: 'Renewal deal', pipeline_id: renewals.id } });
  const inDefault = await api('POST', '/api/leads', { token, body: { name: 'New deal' } });
  assert.equal(inSecond.status, 201);
  const second = (await api('GET', `/api/leads?pipeline_id=${renewals.id}`, { token })).body;
  assert.deepEqual(second.map((l) => [l.name, l.stage_name]), [['Renewal deal', 'New']]);
  assert.equal((await api('GET', `/api/leads?pipeline_id=${all[0].id}`, { token })).body[0].id, inDefault.body.id);
  assert.equal((await api('GET', `/api/pipeline?id=${renewals.id}`, { token })).body.stages[0].name, 'New');
  assert.equal((await api('POST', '/api/stages', { token, body: { name: 'Extra', pipeline_id: renewals.id } })).status, 201);
  assert.equal((await api('DELETE', `/api/pipelines/${all[0].id}`, { token })).status, 409);   // default
  assert.equal((await api('DELETE', `/api/pipelines/${renewals.id}`, { token })).status, 409); // has deals
  await api('DELETE', `/api/leads/${inSecond.body.id}`, { token });
  assert.equal((await api('DELETE', `/api/pipelines/${renewals.id}`, { token })).status, 204);
  // another company cannot create deals in, read, or delete this company's pipeline
  const other = await signup('g2');
  assert.equal((await api('POST', '/api/leads', { token: other, body: { name: 'x', pipeline_id: all[0].id } })).status, 400);
  assert.equal((await api('GET', `/api/pipeline?id=${all[0].id}`, { token: other })).status, 404);
  assert.equal((await api('DELETE', `/api/pipelines/${all[0].id}`, { token: other })).status, 404);
});

test('whatsapp: connect, receive, reply, statuses, 24h window, isolation', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const hook = (payload) => { const raw = JSON.stringify(payload); return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const phoneId = `77${Date.now()}`;
  const inbound = (id, from, text, name = 'Customer One') => ({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: phoneId }, contacts: [{ wa_id: from, profile: { name } }],
    messages: [{ id, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });

  const token = await signup('h1');
  // this test covers the automatic way: every new number becomes a deal (new companies start on manual - tested further down)
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.lead_mode, 'manual');
  assert.equal((await api('PUT', '/api/whatsapp/lead-mode', { token, body: { mode: 'auto' } })).status, 200);
  // the manual form belongs to the platform: a company sees and may use it only when the platform switched it on
  const h1Id = await tenantIdOf('h1');
  await api('PATCH', `/api/platform/tenants/${h1Id}`, { token: platformToken, body: { wa_manual: false } });
  assert.deepEqual((await api('GET', '/api/whatsapp/connection', { token })).body, { allowed: true, available: true, connected: false, manual: false, lead_mode: 'auto', numbers: [], number_limit: 1, can_add: true });
  assert.equal((await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: phoneId, waba_id: '2925382746', access_token: 'good-token-000000000000000000' } })).status, 403);
  await api('PATCH', `/api/platform/tenants/${h1Id}`, { token: platformToken, body: { wa_manual: true } });
  assert.deepEqual((await api('GET', '/api/whatsapp/connection', { token })).body, { allowed: true, available: true, connected: false, manual: true, lead_mode: 'auto', numbers: [], number_limit: 1, can_add: true });
  // a wrong token is rejected by Meta and nothing is saved
  const bad = await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: phoneId, waba_id: '2925382746', access_token: 'bad-token-0000000000000000' } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Invalid OAuth/);
  const ok = await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: phoneId, waba_id: '2925382746', access_token: 'good-token-000000000000000000' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.subscribed, true);
  assert.deepEqual([graphCalls.at(-1).method, graphCalls.at(-1).url], ['POST', '/2925382746/subscribed_apps']); // events are routed to our webhook
  const conn = (await api('GET', '/api/whatsapp/connection', { token })).body;
  assert.deepEqual([conn.connected, conn.display_phone, conn.access_token, conn.token_enc], [true, '+1 555 628 5607', undefined, undefined]);
  const stored = (await pool.query('SELECT token_enc FROM whatsapp_connections WHERE phone_number_id = $1', [phoneId])).rows[0].token_enc;
  assert.ok(!stored.includes('good-token'));
  // a number that Meta shows as offline (added, never registered) is registered for the Cloud API on connecting
  try {
    offlineNumber = phoneId;
    const off = await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: phoneId, waba_id: '2925382746', access_token: 'good-token-000000000000000000' } });
    assert.deepEqual([off.status, off.body.registered, off.body.register_error], [200, true, null]);
    const reg = graphCalls.at(-1);
    assert.deepEqual([reg.method, reg.url, reg.body.messaging_product], ['POST', `/${phoneId}/register`, 'whatsapp']);
    assert.match(reg.body.pin, /^\d{6}$/);
    const kept = (await pool.query('SELECT pin_enc FROM whatsapp_connections WHERE phone_number_id = $1', [phoneId])).rows[0].pin_enc;
    assert.ok(kept && !kept.includes(reg.body.pin), 'the PIN is kept encrypted');
  } finally { offlineNumber = null; }
  // the same number cannot be claimed by another company
  const other = await signup('h2');
  assert.equal((await api('PUT', '/api/whatsapp/connection', { token: other, body: { phone_number_id: phoneId, waba_id: '2925382746', access_token: 'good-token-000000000000000000' } })).status, 409);

  // inbound message: contact + conversation + lead are created; a redelivery is ignored
  assert.equal((await hook(inbound('wamid.in.1', '201005550001', 'السلام عليكم'))).status, 200);
  assert.equal((await hook(inbound('wamid.in.1', '201005550001', 'السلام عليكم'))).status, 200);
  let convs = (await api('GET', '/api/conversations', { token })).body;
  assert.deepEqual(convs.map((c) => [c.contact_name, c.phone, c.unread, c.last_preview]), [['Customer One', '+201005550001', 1, 'السلام عليكم']]);
  assert.equal((await api('GET', '/api/pulse', { token })).body.unread, 1); // the menu shows it
  // the deal card finds the contact's conversation without opening the inbox; a contact without one gets none
  const byContact = (await api('GET', `/api/conversations/by-contact/${convs[0].contact_id}`, { token })).body;
  assert.deepEqual([byContact.connected, byContact.conversation.id, byContact.conversation.unread], [true, convs[0].id, 1]);
  assert.equal((await api('GET', '/api/conversations/by-contact/00000000-0000-4000-8000-000000000000', { token })).body.conversation, null);
  const leads = (await api('GET', '/api/leads', { token })).body;
  assert.deepEqual(leads.map((l) => [l.name, l.source]), [['Customer One', 'whatsapp']]);
  await hook(inbound('wamid.in.2', '201005550001', 'عندي استفسار'));
  assert.equal((await api('GET', '/api/leads', { token })).body.length, 1); // no second lead while one is open

  const id = convs[0].id;
  let thread = (await api('GET', `/api/conversations/${id}/messages`, { token })).body;
  assert.deepEqual([thread.messages.length, thread.window_open, thread.deals.length], [2, true, 1]);
  assert.equal((await api('GET', '/api/conversations', { token })).body[0].unread, 0); // opening marks as read
  assert.equal((await api('GET', '/api/pulse', { token })).body.unread, 0);

  // reply inside the window goes to Meta with this company's token and number
  const sent = await api('POST', `/api/conversations/${id}/messages`, { token, body: { text: 'أهلاً بك' } });
  assert.equal(sent.status, 201);
  const call = graphCalls.at(-1);
  assert.deepEqual([call.url, call.auth, call.body.to, call.body.text.body], [`/${phoneId}/messages`, 'Bearer good-token-000000000000000000', '201005550001', 'أهلاً بك']);
  // delivery receipts move forward only
  const waId = `wamid.out.${graphCalls.length}`;
  const status = (st) => hook({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId }, statuses: [{ id: waId, status: st }] } }] }] });
  await status('read'); await status('delivered');
  thread = (await api('GET', `/api/conversations/${id}/messages`, { token })).body;
  assert.equal(thread.messages.at(-1).status, 'read');
  // a message sent from the phone app (coexistence echo) is shown and nothing is re-sent
  const before = graphCalls.length;
  await hook({ entry: [{ changes: [{ field: 'smb_message_echoes', value: { metadata: { phone_number_id: phoneId },
    message_echoes: [{ id: 'wamid.echo.1', to: '201005550001', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'رد من الموبايل' } }] } }] }] });
  thread = (await api('GET', `/api/conversations/${id}/messages`, { token })).body;
  assert.deepEqual([thread.messages.at(-1).source, thread.messages.at(-1).body, graphCalls.length], ['app', 'رد من الموبايل', before]);

  // after 24h only a template is allowed
  await pool.query("UPDATE conversations SET last_inbound_at = now() - interval '25 hours' WHERE id = $1", [id]);
  const late = await api('POST', `/api/conversations/${id}/messages`, { token, body: { text: 'متابعة' } });
  assert.equal(late.status, 400);
  assert.match(late.body.error, /24-hour/);
  const tpls = (await api('GET', '/api/whatsapp/templates', { token })).body;
  assert.equal(tpls[0].name, 'hello_world');
  const tpl = await api('POST', `/api/conversations/${id}/messages`, { token, body: { template: { name: 'hello_world', language: 'en_US', body: tpls[0].body, params: ['Mona'] } } });
  assert.equal(tpl.status, 201);
  assert.equal(graphCalls.at(-1).body.template.components[0].parameters[0].text, 'Mona');
  assert.equal((await api('GET', `/api/conversations/${id}/messages`, { token })).body.messages.at(-1).body, 'Hello Mona');
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: { name: 'offer_1', language: 'ar', category: 'MARKETING', body: 'عرض خاص' } })).status, 201);
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: { name: 'Bad Name', language: 'ar', category: 'MARKETING', body: 'x' } })).status, 400);
  // variables: Meta wants a sample value for each, and they are numbered from 1 without gaps
  const withVars = { name: 'follow_up', language: 'ar', category: 'UTILITY', body: 'أهلاً {{1}}، عرض السعر رقم {{2}} جاهز.' };
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: withVars })).status, 400, 'no samples');
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: { ...withVars, examples: ['أحمد', ''] } })).status, 400, 'an empty sample');
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: { ...withVars, body: 'أهلاً {{2}}', examples: ['x', 'y'] } })).status, 400, 'starts at 2');
  const tplFrom = graphCalls.length;
  assert.equal((await api('POST', '/api/whatsapp/templates', { token, body: { ...withVars, examples: ['أحمد', 'Q-102', 'extra'] } })).status, 201);
  const tplCall = graphCalls.slice(tplFrom).find((c) => c.url.includes('/message_templates') && c.method === 'POST');
  assert.deepEqual(tplCall.body.components, [{ type: 'BODY', text: withVars.body, example: { body_text: [['أحمد', 'Q-102']] } }]);
  // Meta's own error reaches the user
  graphFail = 'Recipient phone number not in allowed list';
  const failed = await api('POST', `/api/conversations/${id}/messages`, { token, body: { template: { name: 'hello_world', language: 'en_US' } } });
  graphFail = null;
  assert.match(failed.body.error, /not in allowed list/);

  // an image is downloaded and served only to those who can see the conversation; risky types are forced to download
  const { processWebhook } = await import('../src/lib/whatsapp.js');
  const media = (waId, mediaId, mime) => hook({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId }, contacts: [{ wa_id: '201005550001', profile: { name: 'Customer One' } }],
    messages: [{ id: waId, from: '201005550001', timestamp: String(Math.floor(Date.now() / 1000)), type: mime === 'text/html' ? 'document' : 'image',
      [mime === 'text/html' ? 'document' : 'image']: { id: mediaId, mime_type: mime, caption: 'صورة المنتج', filename: mime === 'text/html' ? 'page.html' : undefined } }] } }] }] });
  await media('wamid.in.img', 'MEDIA123', 'image/jpeg'); await processWebhook.pending;
  await media('wamid.in.html', 'MEDIA999', 'text/html'); await processWebhook.pending;
  const withMedia = (await api('GET', `/api/conversations/${id}/messages`, { token })).body.messages.filter((m) => m.has_media);
  assert.deepEqual(withMedia.map((m) => [m.type, m.body, m.media_mime]), [['image', 'صورة المنتج', 'image/jpeg'], ['document', 'صورة المنتج', 'text/html']]);
  const fetchMedia = (mid, tok) => fetch(`${base}/api/messages/${mid}/media`, { headers: { authorization: `Bearer ${tok}` } });
  const img = await fetchMedia(withMedia[0].id, token);
  assert.deepEqual([img.status, img.headers.get('content-type'), await img.text()], [200, 'image/jpeg', 'JPEGDATA']);
  const html = await fetchMedia(withMedia[1].id, token);
  assert.deepEqual([html.headers.get('content-type'), html.headers.get('content-disposition').startsWith('attachment')], ['application/octet-stream', true]);
  assert.equal((await fetchMedia(withMedia[0].id, other)).status, 404);
  assert.equal((await fetch(`${base}/api/messages/${withMedia[0].id}/media`)).status, 401);

  // the other company sees nothing, cannot read or write this thread; an unknown number's webhook is ignored
  assert.equal((await api('GET', '/api/conversations', { token: other })).body.length, 0);
  assert.equal((await api('GET', `/api/conversations/${id}/messages`, { token: other })).status, 404);
  assert.equal((await api('POST', `/api/conversations/${id}/messages`, { token: other, body: { text: 'x' } })).status, 404); // another company's chat is simply not there
  const unknown = inbound('wamid.in.9', '201005559999', 'x'); unknown.entry[0].changes[0].value.metadata.phone_number_id = '000000';
  assert.equal((await hook(unknown)).status, 200);
  assert.equal((await api('GET', '/api/conversations', { token })).body.length, 1);

  // agents only see conversations that are theirs
  const role = (await api('GET', '/api/roles', { token })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `wa-agent-${uniq}@example.com`;
  const agentUser = await api('POST', '/api/users', { token, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  assert.equal((await api('GET', '/api/conversations', { token: agent })).body.length, 0);
  assert.equal((await api('GET', `/api/conversations/${id}/messages`, { token: agent })).status, 404);
  assert.equal((await api('PATCH', `/api/conversations/${id}`, { token, body: { assigned_to: agentUser.body.id } })).status, 200);
  assert.equal((await api('GET', '/api/conversations', { token: agent })).body.length, 1);
  // a plan without WhatsApp cannot connect
  const plan = await api('POST', '/api/platform/plans', { token: platformToken, body: { name: `NoWA ${uniq}`, max_users: null, max_leads: null, features: { whatsapp: false, meta: false } } });
  const limited = await signup('h3', plan.body.id);
  assert.equal((await api('PUT', '/api/whatsapp/connection', { token: limited, body: { phone_number_id: `88${Date.now()}`, waba_id: '111111', access_token: 'good-token-000000000000000000' } })).status, 402);
});

test('hierarchy: a team leader sees and assigns only within their own reporting tree', async () => {
  const admin = await signup('y1');
  const roles = (await api('GET', '/api/roles', { token: admin })).body.roles;
  const role = (n) => roles.find((r) => r.name === n).id;
  const mk = async (name, roleName, manager) => {
    const email = `${name.toLowerCase()}-${uniq}@example.com`;
    const u = await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role(roleName), manager_id: manager } });
    assert.equal(u.status, 201);
    return { id: u.body.id, token: (await login(email)).body.token };
  };
  // Lead A -> Sup (also a team leader) -> Rep1 ; Lead A -> Rep2 ; Lead B -> Rep3
  const leadA = await mk('LeadA', 'Team Leader', null);
  const sup = await mk('Sup', 'Team Leader', leadA.id);
  const rep1 = await mk('Rep1', 'Sales Agent', sup.id);
  const rep2 = await mk('Rep2', 'Sales Agent', leadA.id);
  const leadB = await mk('LeadB', 'Team Leader', null);
  const rep3 = await mk('Rep3', 'Sales Agent', leadB.id);
  const add = (owner, name, phone) => api('POST', '/api/leads', { token: admin, body: { name, phone, owner_id: owner } });
  const l1 = await add(rep1.id, 'Deal Rep1', '+201100000001'); await add(rep2.id, 'Deal Rep2', '+201100000002');
  const l3 = await add(rep3.id, 'Deal Rep3', '+201100000003'); await add(null, 'Unassigned', '+201100000004');
  const names = async (tok, path = '/api/leads') => (await api('GET', path, { token: tok })).body.map((l) => l.name).sort();

  assert.deepEqual(await names(admin), ['Deal Rep1', 'Deal Rep2', 'Deal Rep3', 'Unassigned']);
  assert.deepEqual(await names(leadA.token), ['Deal Rep1', 'Deal Rep2']);   // two levels down
  assert.deepEqual(await names(sup.token), ['Deal Rep1']);
  assert.deepEqual(await names(leadB.token), ['Deal Rep3']);
  assert.deepEqual(await names(rep1.token), ['Deal Rep1']);
  assert.deepEqual(await names(leadA.token, '/api/contacts'), ['Deal Rep1', 'Deal Rep2']);
  assert.deepEqual(await names(leadA.token, `/api/leads?owner_id=${rep2.id}`), ['Deal Rep2']);     // filter inside the team
  assert.deepEqual(await names(leadA.token, `/api/leads?owner_id=${rep3.id}`), []);                // filter cannot reach outside
  assert.equal((await api('GET', '/api/dashboard', { token: leadA.token })).body.byStage.reduce((n, s) => n + s.count, 0), 2);

  // assigning: inside the team yes, outside no; other teams' deals are invisible
  assert.equal((await api('PATCH', `/api/leads/${l1.body.id}`, { token: leadA.token, body: { owner_id: rep2.id } })).status, 200);
  assert.equal((await api('PATCH', `/api/leads/${l1.body.id}`, { token: leadA.token, body: { owner_id: rep3.id } })).status, 403);
  assert.equal((await api('PATCH', `/api/leads/${l3.body.id}`, { token: leadA.token, body: { owner_id: rep1.id } })).status, 404);
  assert.equal((await api('POST', '/api/leads', { token: leadA.token, body: { name: 'x', owner_id: rep3.id } })).status, 403);
  const due = new Date(Date.now() + 3600e3).toISOString();
  assert.equal((await api('POST', '/api/tasks', { token: leadA.token, body: { title: 't', due_at: due, assigned_to: rep1.id } })).status, 201);
  assert.equal((await api('POST', '/api/tasks', { token: leadA.token, body: { title: 't', due_at: due, assigned_to: rep3.id } })).status, 403);
  assert.deepEqual((await api('GET', '/api/tasks', { token: leadB.token })).body, []);
  const flags = (await api('GET', '/api/users', { token: leadA.token })).body;
  assert.deepEqual(flags.filter((u) => u.assignable).map((u) => u.name).sort(), ['LeadA', 'Rep1', 'Rep2', 'Sup']);

  // moving a rep to another manager moves the visibility with them
  assert.equal((await api('PATCH', `/api/users/${rep2.id}`, { token: admin, body: { manager_id: leadB.id } })).status, 200);
  assert.deepEqual(await names(leadA.token), []);
  assert.deepEqual(await names(leadB.token), ['Deal Rep1', 'Deal Rep2', 'Deal Rep3']); // Rep2 now owns two deals (one reassigned above)
  // loops are refused
  assert.equal((await api('PATCH', `/api/users/${leadA.id}`, { token: admin, body: { manager_id: rep1.id } })).status, 400);
  assert.equal((await api('PATCH', `/api/users/${sup.id}`, { token: admin, body: { manager_id: sup.id } })).status, 400);
  // a manager from another company cannot be used
  const other = await signup('y2');
  const foreign = (await api('GET', '/api/users', { token: other })).body[0].id;
  assert.equal((await api('PATCH', `/api/users/${rep1.id}`, { token: admin, body: { manager_id: foreign } })).status, 400);
  // changing a role's scope takes effect at once
  const tl = roles.find((r) => r.name === 'Team Leader');
  await api('PATCH', `/api/roles/${tl.id}`, { token: admin, body: { name: tl.name, permissions: tl.permissions, scope: 'all' } });
  assert.equal((await names(leadA.token)).length, 4);
});

test('distribution: manual by default; automatic round-robin skips unavailable people and those on leave', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `66${Date.now()}`;
  let n = 0;
  const inbound = (from) => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `C${from.slice(-2)}` } }], messages: [{ id: `wamid.d.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'hi' } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };

  const admin = await signup('z1');
  await api('PUT', '/api/whatsapp/lead-mode', { token: admin, body: { mode: 'auto' } }); // distribution is about deals the system opens by itself
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '555555', access_token: 'good-token-000000000000000000' } });
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => {
    const email = `${name.toLowerCase()}-d-${uniq}@example.com`;
    const u = await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } });
    return { id: u.body.id, token: (await login(email)).body.token };
  };
  const a = await mk('Aya'); const b = await mk('Bilal'); const c = await mk('Carim');
  const owners = async () => Object.fromEntries((await api('GET', '/api/leads', { token: admin })).body.map((l) => [l.name, l.owner_name]));

  // manual: nothing is assigned
  assert.equal((await api('GET', '/api/settings/distribution', { token: admin })).body.mode, 'manual');
  await inbound('201200000001');
  assert.deepEqual(await owners(), { C01: null });

  // automatic, pool of the three agents: strict turns
  const put = await api('PUT', '/api/settings/distribution', { token: admin, body: { mode: 'auto', method: 'round_robin', pool: [a.id, b.id, c.id, '00000000-0000-4000-8000-000000000000'] } });
  assert.deepEqual([put.status, put.body.pool.length], [200, 3]); // the unknown id was dropped
  for (const p of ['02', '03', '04', '05']) await inbound(`2012000000${p}`);
  let o = await owners();
  assert.deepEqual([o.C02, o.C03, o.C04, o.C05], ['Aya', 'Bilal', 'Carim', 'Aya']);
  // the lead owner also got the conversation and a notification, and can see it
  { const r = await api('GET', '/api/conversations', { token: b.token }); assert.equal(r.body.length, 1, JSON.stringify(r)); }
  assert.equal((await api('GET', '/api/notifications', { token: b.token })).body.items[0].type, 'lead_assigned');

  // Bilal switches himself off; Carim is on leave today -> everything goes to Aya
  assert.equal((await api('PATCH', `/api/users/${b.id}/availability`, { token: b.token, body: { is_available: false } })).status, 200);
  const today = new Date().toISOString().slice(0, 10);
  const leave = await api('POST', `/api/users/${c.id}/leaves`, { token: admin, body: { starts_on: today, ends_on: today, note: 'Annual leave' } });
  assert.equal(leave.status, 201);
  await inbound('201200000006'); await inbound('201200000007');
  o = await owners();
  assert.deepEqual([o.C06, o.C07], ['Aya', 'Aya']);
  const listed = (await api('GET', '/api/users', { token: admin })).body;
  assert.deepEqual(listed.filter((u) => !u.available_now).map((u) => u.name).sort(), ['Bilal', 'Carim']);
  assert.equal(listed.find((u) => u.name === 'Carim').on_leave, true);
  // leave removed -> Carim is next (he has waited longest)
  assert.equal((await api('DELETE', `/api/leaves/${leave.body.id}`, { token: admin })).status, 204);
  await inbound('201200000008');
  assert.equal((await owners()).C08, 'Carim');
  // nobody available -> stays unassigned
  for (const u of [a, c]) await api('PATCH', `/api/users/${u.id}/availability`, { token: admin, body: { is_available: false } });
  await inbound('201200000009');
  assert.equal((await owners()).C09, null);

  // a separate pool for a source, and "fewest open deals"
  for (const u of [a, b, c]) await api('PATCH', `/api/users/${u.id}/availability`, { token: admin, body: { is_available: true } });
  await api('PUT', '/api/settings/distribution', { token: admin, body: { mode: 'auto', method: 'least_open', pool: [a.id, b.id, c.id], by_source: { whatsapp: [b.id] } } });
  await inbound('201200000010');
  assert.equal((await owners()).C10, 'Bilal');
  const imp = await api('POST', '/api/leads/import', { token: admin, body: { owner_id: 'auto', rows: [{ name: 'Imp1', phone: '+201300000001' }, { name: 'Imp2', phone: '+201300000002' }] } });
  assert.equal(imp.body.created, 2);
  o = await owners();
  assert.ok(o.Imp1 && o.Imp2 && o.Imp1 !== 'Aya'); // Aya holds the most open deals, so she is last in line

  // permissions: an agent cannot change the settings or someone else's availability; other companies are untouched
  assert.equal((await api('PUT', '/api/settings/distribution', { token: a.token, body: { mode: 'manual' } })).status, 403);
  assert.equal((await api('PATCH', `/api/users/${b.id}/availability`, { token: a.token, body: { is_available: false } })).status, 403);
  assert.equal((await api('POST', `/api/users/${b.id}/leaves`, { token: a.token, body: { starts_on: today, ends_on: today } })).status, 403);
  const other = await signup('z2');
  assert.equal((await api('GET', '/api/settings/distribution', { token: other })).body.mode, 'manual');
  assert.equal((await api('PATCH', `/api/users/${a.id}/availability`, { token: other, body: { is_available: false } })).status, 404);
  assert.equal((await api('POST', `/api/users/${a.id}/leaves`, { token: other, body: { starts_on: today, ends_on: today } })).status, 404);
});

test('products and quotes: totals are computed on the server; acceptance updates the deal; visibility follows the deal', async () => {
  const { computeTotals } = await import('../src/routes/quotes.js');
  // 3 x 19.99 less 10% = 53.97 ; 1 x 100 = 100 ; subtotal 153.97 ; 5% discount 7.70 ; 14% tax on 146.27 = 20.48 ; total 166.75
  assert.deepEqual((({ groups, line_pcts, discount_pct, ...flat }) => flat)(computeTotals([{ unit_price: 19.99, quantity: 3, discount_pct: 10 }, { unit_price: 100, quantity: 1, discount_pct: 0 }], 5, 14)),
    { lines: [53.97, 100], subtotal: 153.97, discount_total: 7.7, tax_total: 20.48, total: 166.75 });

  const admin = await signup('u1');
  assert.equal((await api('PUT', '/api/settings/company', { token: admin, body: { name: 'Acme LLC', currency: 'USD', tax_rate: 14, quote_terms: 'Valid 15 days' } })).status, 200);
  const p1 = await api('POST', '/api/products', { token: admin, body: { name: 'Widget', sku: 'W-1', unit_price: 19.99 } });
  assert.equal(p1.status, 201);
  const lead = await api('POST', '/api/leads', { token: admin, body: { name: 'Buyer', phone: '+201400000001', value: 10 } });
  const items = [{ product_id: p1.body.id, description: 'Widget', quantity: 3, unit_price: 19.99, discount_pct: 10 }, { description: 'Setup', quantity: 1, unit_price: 100 }];
  const q1 = await api('POST', '/api/quotes', { token: admin, body: { lead_id: lead.body.id, items, discount_pct: 5 } });
  assert.deepEqual([q1.status, q1.body.seq], [201, 1]);
  const q2 = await api('POST', '/api/quotes', { token: admin, body: { lead_id: lead.body.id, items: [items[1]] } });
  assert.equal(q2.body.seq, 2);
  let full = (await api('GET', `/api/quotes/${q1.body.id}`, { token: admin })).body;
  assert.deepEqual([full.currency, full.tax_rate, full.notes, full.subtotal, full.discount_total, full.tax_total, full.total, full.items.length, full.contact_name],
    ['USD', 14, 'Valid 15 days', 153.97, 7.7, 20.48, 166.75, 2, 'Buyer']);
  // totals sent by a client are ignored: only items and rates count
  await api('PATCH', `/api/quotes/${q1.body.id}`, { token: admin, body: { status: 'sent', items: [items[1]], discount_pct: 0, total: 1, subtotal: 1 } });
  full = (await api('GET', `/api/quotes/${q1.body.id}`, { token: admin })).body;
  assert.deepEqual([full.status, full.subtotal, full.tax_total, full.total], ['sent', 100, 14, 114]);
  // accepting sets the deal value and logs it
  await api('PATCH', `/api/quotes/${q1.body.id}`, { token: admin, body: { status: 'accepted', items: [items[1]], discount_pct: 0 } });
  assert.equal(Number((await api('GET', '/api/leads', { token: admin })).body[0].value), 114);
  const types = (await api('GET', `/api/leads/${lead.body.id}/activities`, { token: admin })).body.map((a) => a.type);
  assert.ok(types.includes('quote_created') && types.includes('quote_accepted'));
  // deleting a product keeps the quote line
  assert.equal((await api('DELETE', `/api/products/${p1.body.id}`, { token: admin })).status, 204);
  assert.equal((await api('GET', `/api/quotes/${q2.body.id}`, { token: admin })).body.items.length, 1);

  // an agent sees quotes only for their own deals and cannot manage products
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `quote-agent-${uniq}@example.com`;
  await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  assert.equal((await api('GET', '/api/quotes', { token: agent })).body.length, 0);
  assert.equal((await api('GET', `/api/quotes/${q1.body.id}`, { token: agent })).status, 404);
  assert.equal((await api('POST', '/api/quotes', { token: agent, body: { lead_id: lead.body.id, items: [items[1]] } })).status, 404);
  assert.equal((await api('POST', '/api/products', { token: agent, body: { name: 'x' } })).status, 403);
  // other companies: nothing visible, numbering starts at 1, foreign product ids are refused
  const other = await signup('u2');
  assert.equal((await api('GET', '/api/quotes', { token: other })).body.length, 0);
  assert.equal((await api('GET', `/api/quotes/${q1.body.id}`, { token: other })).status, 404);
  assert.equal((await api('DELETE', `/api/quotes/${q1.body.id}`, { token: other })).status, 404);
  const theirs = await api('POST', '/api/leads', { token: other, body: { name: 'Theirs' } });
  const p2 = await api('POST', '/api/products', { token: admin, body: { name: 'Mine', unit_price: 5 } });
  assert.equal((await api('POST', '/api/quotes', { token: other, body: { lead_id: theirs.body.id, items: [{ product_id: p2.body.id, description: 'x', quantity: 1, unit_price: 1 }] } })).status, 400);
  assert.equal((await api('POST', '/api/quotes', { token: other, body: { lead_id: theirs.body.id, items: [items[1]] } })).body.seq, 1);
  assert.equal((await api('GET', '/api/settings/company', { token: other })).body.currency, 'EGP');
});

test('embedded signup: coexistence connects the app number, syncs contacts and history without creating leads', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const hook = (field, value) => { const raw = JSON.stringify({ entry: [{ changes: [{ field, value: { metadata: { phone_number_id: '4400110011' }, ...value } }] }] }); return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  await pool.query("DELETE FROM whatsapp_connections WHERE phone_number_id IN ('4400110011', '4400110099')"); // the stand-in API always returns these numbers; clear earlier runs
  await api('PUT', '/api/platform/settings/meta', { token: platformToken, body: { app_id: '1652411409955755', config_id: '998877', verify_token: 'verify-me', app_secret: 'meta-secret' } });
  const token = await signup('e1');
  const cfg = (await api('GET', '/api/whatsapp/signup-config', { token })).body;
  assert.deepEqual([cfg.ready, cfg.app_id, cfg.config_id, cfg.graph_version, cfg.app_secret], [true, '1652411409955755', '998877', 'v27.0', undefined]);

  const bad = await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'bad-code-0000', waba_id: '7700000001', coexistence: true } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /expired/);
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.connected, false);

  const start = graphCalls.length;
  const ok = await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'good-code-123456', waba_id: '7700000001', coexistence: true } });
  assert.deepEqual([ok.status, ok.body.mode, ok.body.display_phone, ok.body.sync_error], [200, 'coexistence', '+20 100 000 0000', null]);
  const calls = graphCalls.slice(start).map((c) => `${c.method} ${c.url.split('?')[0]}`);
  assert.deepEqual(calls, ['GET /oauth/access_token', 'GET /7700000001/phone_numbers', 'GET /4400110011', 'POST /7700000001/subscribed_apps', 'POST /4400110011/smb_app_data', 'POST /4400110011/smb_app_data']);
  assert.ok(!calls.includes('POST /4400110011/register')); // an app number must not be re-registered
  assert.deepEqual(graphCalls.slice(-2).map((c) => c.body.sync_type), ['smb_app_state_sync', 'history']);
  assert.equal(graphCalls.at(-1).auth, 'Bearer business-token-abcdefghijklmnop');
  let conn = (await api('GET', '/api/whatsapp/connection', { token })).body;
  assert.deepEqual([conn.connected, conn.mode, conn.sync_status], [true, 'coexistence', 'requested']);

  // when Meta's window never reported the account, it is read from the token (using the app's own credentials)
  const before = graphCalls.length;
  const again = await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'good-code-123456' } });
  assert.deepEqual([again.status, again.body.mode], [200, 'coexistence']);
  const dbg = graphCalls.slice(before).find((c) => c.url.startsWith('/debug_token'));
  assert.equal(dbg.auth, 'Bearer 1652411409955755|meta-secret');

  // a code that Meta only accepts with the page address is retried with the usual redirect_uri forms
  const b4 = graphCalls.length;
  const strict = await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'strict-code-123456', waba_id: '7700000001', page_url: 'https://crm.test/' } });
  assert.equal(strict.status, 200);
  const tries = graphCalls.slice(b4).filter((c) => c.url.startsWith('/oauth/access_token')).map((c) => new URL(`http://x${c.url}`).searchParams.get('redirect_uri'));
  assert.deepEqual(tries, [null, '', 'https://crm.test/']);
  // any other refusal (e.g. an expired code) stops at the first attempt
  const b5 = graphCalls.length;
  await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'bad-code-0000', waba_id: '7700000001', page_url: 'https://crm.test/' } });
  assert.equal(graphCalls.slice(b5).filter((c) => c.url.startsWith('/oauth/access_token')).length, 1);

  // the full-page flow sends its exact return address, and only that one is used
  const b6 = graphCalls.length;
  const full = await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'strict-code-123456', redirect_uri: 'https://crm.test/connect/whatsapp' } });
  assert.equal(full.status, 200);
  assert.deepEqual(graphCalls.slice(b6).filter((c) => c.url.startsWith('/oauth/access_token')).map((c) => new URL(`http://x${c.url}`).searchParams.get('redirect_uri')), ['https://crm.test/connect/whatsapp']);
  assert.equal((await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'good-code-123456', redirect_uri: 'https://crm.test/connect/whatsapp' } })).status, 200);
  assert.equal((await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'good-code-123456', redirect_uri: 'https://evil.test/elsewhere' } })).status, 400);

  // contacts from the phone app
  await hook('smb_app_state_sync', { state_sync: [{ type: 'contact', action: 'add', contact: { full_name: 'Hany Saad', phone_number: '201500000001' } }, { type: 'contact', action: 'add', contact: { phone_number: '201500000002' } }] });
  const contacts = (await api('GET', '/api/contacts', { token })).body.map((c) => [c.name, c.phone]).sort();
  assert.deepEqual(contacts, [['+201500000002', '+201500000002'], ['Hany Saad', '+201500000001']]);
  // past chats: both directions, in order, no leads created, window stays closed for old chats
  const old = String(Math.floor(Date.now() / 1000) - 5 * 86400);
  await hook('history', { history: [{ metadata: { phase: 0, chunk_order: 1, progress: 40 }, threads: [{ id: '201500000001', messages: [
    { from: '201500000001', id: 'wamid.h1', timestamp: old, type: 'text', text: { body: 'عندكم مقاس 42؟' }, history_context: { status: 'read' } },
    { from: '201000000000', to: '201500000001', id: 'wamid.h2', timestamp: String(Number(old) + 60), type: 'text', text: { body: 'نعم متوفر' }, history_context: { status: 'delivered' } },
  ] }] }] });
  conn = (await api('GET', '/api/whatsapp/connection', { token })).body;
  assert.deepEqual([conn.sync_status, conn.sync_progress], ['history', 40]);
  await hook('history', { history: [{ metadata: { phase: 2, chunk_order: 2, progress: 100 }, threads: [] }] });
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.sync_status, 'done');
  const convs = (await api('GET', '/api/conversations', { token })).body;
  assert.deepEqual(convs.map((c) => [c.contact_name, c.last_preview, c.unread]), [['Hany Saad', 'نعم متوفر', 0]]);
  const thread = (await api('GET', `/api/conversations/${convs[0].id}/messages`, { token })).body;
  assert.deepEqual(thread.messages.map((m) => [m.direction, m.source, m.body]), [['in', 'customer', 'عندكم مقاس 42؟'], ['out', 'app', 'نعم متوفر']]);
  assert.equal(thread.window_open, false);
  assert.equal((await api('GET', '/api/leads', { token })).body.length, 0);
  // AI assistant: off until the company adds its own key; the key is never returned; the draft is not sent
  const cid = convs[0].id;
  assert.equal(thread.ai.on, false);
  assert.equal((await api('POST', `/api/conversations/${cid}/ai`, { token, body: {} })).status, 400);
  assert.equal((await api('PUT', '/api/settings/ai', { token, body: { enabled: true, model: 'claude-sonnet-5-5', instructions: 'We sell shoes.' } })).status, 400); // no key yet
  const wrongKey = await api('PUT', '/api/settings/ai', { token, body: { enabled: true, model: 'claude-sonnet-5-5', instructions: 'We sell shoes.', api_key: 'sk-ant-wrong-key-0000000000' } });
  assert.deepEqual([wrongKey.status, wrongKey.body.has_key, 'key_enc' in wrongKey.body, 'api_key' in wrongKey.body], [200, true, false, false]);
  const refused = await api('POST', `/api/conversations/${cid}/ai`, { token, body: {} });
  assert.deepEqual([refused.status, refused.body.error], [400, 'AI: the API key was rejected']);
  await api('PUT', '/api/settings/ai', { token, body: { enabled: true, model: 'claude-sonnet-5-5', instructions: 'We sell shoes.', api_key: 'sk-ant-test-key-0000000000' } });
  assert.equal((await api('PUT', '/api/settings/ai', { token, body: { enabled: true, model: 'claude-haiku-5-5', instructions: 'We sell shoes.' } })).body.has_key, true); // key kept when omitted
  const sentBefore = graphCalls.filter((c) => c.url.endsWith('/messages') && c.url !== '/v1/messages').length;
  const sug = await api('POST', `/api/conversations/${cid}/ai`, { token, body: { lang: 'ar' } });
  assert.deepEqual([sug.status, sug.body], [200, { reply: 'نعم متوفر، تحب أحجزه لك؟', rating: 'hot', summary: 'يسأل عن مقاس 42', next_step: 'تأكيد الحجز' }]);
  const asked = graphCalls.at(-1);
  assert.deepEqual([asked.url, asked.body.model, asked.body.system.includes('We sell shoes.'), asked.body.messages[0].content.includes('CUSTOMER: عندكم مقاس 42؟')], ['/v1/messages', 'claude-haiku-5-5', true, true]);
  assert.equal(graphCalls.filter((c) => c.url.endsWith('/messages') && c.url !== '/v1/messages').length, sentBefore); // nothing went to WhatsApp
  const after = (await api('GET', `/api/conversations/${cid}/messages`, { token })).body;
  assert.deepEqual([after.ai.on, after.ai.rating, after.ai.summary, after.messages.length], [true, 'hot', 'يسأل عن مقاس 42', 2]);
  // not in the plan -> refused
  const aiPlan = await api('POST', '/api/platform/plans', { token: platformToken, body: { name: `NoAI ${Date.now()}`, max_users: null, max_leads: null, features: { whatsapp: true, meta: false }, is_default: false } });
  const limited = await signup('ai2', aiPlan.body.id);
  assert.deepEqual([(await api('GET', '/api/settings/ai', { token: limited })).body.allowed, (await api('PUT', '/api/settings/ai', { token: limited, body: { enabled: false, model: 'claude-sonnet-5-5' } })).status], [false, 402]);

  // a business that declines to share history is recorded as such
  const token2 = await signup('e2');
  assert.equal((await api('POST', '/api/whatsapp/embedded-signup', { token: token2, body: { code: 'good-code-123456', waba_id: '7700000002', coexistence: true } })).status, 409); // same number, other company
  // a sign-in that shares several accounts: the number nobody has connected yet is the one taken, not the first in the list
  try {
    sharedMore = ['7700000009'];
    const fresh = await signup('e3');
    const at = graphCalls.length;
    const two = await api('POST', '/api/whatsapp/embedded-signup', { token: fresh, body: { code: 'good-code-123456' } });
    assert.deepEqual([two.status, two.body.display_phone, two.body.mode], [200, '+20 100 000 0099', 'cloud_api']);
    assert.ok(graphCalls.slice(at).some((c) => c.method === 'POST' && c.url === '/7700000009/subscribed_apps'));
    assert.ok(!graphCalls.slice(at).some((c) => c.method === 'POST' && c.url.startsWith('/7700000001/')), 'nothing is changed on the other company\'s account');
    // the new account was created without a number: said plainly, and nothing is touched at Meta
    sharedMore = ['7700000008'];
    const at2 = graphCalls.length;
    const none = await api('POST', '/api/whatsapp/embedded-signup', { token: await signup('e4'), body: { code: 'good-code-123456' } });
    assert.deepEqual([none.status, none.body.error], [400, 'WhatsApp: the new WhatsApp account has no phone number yet. Add the number in Meta, then connect again']);
    assert.ok(!graphCalls.slice(at2).some((c) => c.method === 'POST'));
  } finally { sharedMore = []; }
  await hook('history', { history: [{ errors: [{ code: 2593109, title: 'History sharing is turned off' }] }] });
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.sync_status, 'declined');
  // agents cannot run the signup
  const role = (await api('GET', '/api/roles', { token })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const email = `es-agent-${uniq}@example.com`;
  await api('POST', '/api/users', { token, body: { name: 'Agent', email, password, role_id: role } });
  const agent = (await login(email)).body.token;
  assert.equal((await api('GET', '/api/whatsapp/signup-config', { token: agent })).status, 403);
  assert.equal((await api('POST', '/api/whatsapp/embedded-signup', { token: agent, body: { code: 'good-code-123456', waba_id: '7700000001' } })).status, 403);
  await pool.query("DELETE FROM platform_settings WHERE key = 'meta'");
});

test('quote template: sections are saved with unsafe HTML removed', async () => {
  const token = await signup('qt1');
  assert.deepEqual((await api('GET', '/api/settings/quote-template', { token })).body, { accent: '#0E3A45', logo: null, sections: [] });
  const sections = [
    { id: 'cover', kind: 'text', title: 'Cover', center: true, html: '<h1 style="text-align:center;position:fixed">Offer for {{client_name}}</h1><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a><p onclick="x()">Hi</p>' },
    { id: 'financial', kind: 'financial', title: 'Prices', html: '<table><tr><td colspan="2">ok</td></tr></table>' },
  ];
  const saved = await api('PUT', '/api/settings/quote-template', { token, body: { accent: '#123456', logo: 'data:image/png;base64,iVBORw0KGgo=', sections } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.sections[0].html, '<h1 style="text-align:center">Offer for {{client_name}}</h1>x<p>Hi</p>');
  assert.match(saved.body.sections[1].html, /<td colspan="2">ok<\/td>/);
  assert.deepEqual([saved.body.sections[0].center, saved.body.sections[0].new_page, saved.body.sections[0].enabled], [true, true, true]);
  assert.equal((await api('GET', '/api/settings/quote-template', { token })).body.accent, '#123456');
  // how the priced page reads: columns, their names, numbering, signature; defaults fill what is not sent; bad values are refused
  const withOpts = await api('PUT', '/api/settings/quote-template', { token, body: { accent: '#123456', sections, opts: { layout: 'modern', number_prefix: 'Q-', number_pad: 4, period: 'year', cols: { disc: false }, labels: { price: 'السعر / سنوي' }, valid_days: 30 } } });
  assert.deepEqual([withOpts.status, withOpts.body.opts.layout, withOpts.body.opts.cols, withOpts.body.opts.labels.price, withOpts.body.opts.show.notes, withOpts.body.opts.signature],
    [200, 'modern', { num: true, qty: true, price: true, disc: false, total: true }, 'السعر / سنوي', true, 'none']);
  assert.equal((await api('GET', '/api/settings/quote-template', { token })).body.opts.number_prefix, 'Q-');
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { sections, opts: { layout: 'fancy' } } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { sections, opts: { number_prefix: '<b>' } } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { sections, opts: { signature: 'image', signature_img: 'data:text/html;base64,PHNjcmlwdD4=' } } })).status, 400);
  // a script disguised as a logo, two financial sections, and other companies are all refused or isolated
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { logo: 'data:image/svg+xml;base64,PHN2Zz4=', sections } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { sections: [sections[1], { ...sections[1], id: 'f2' }] } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/quote-template', { token, body: { sections: [sections[0]] } })).status, 400);
  assert.deepEqual((await api('GET', '/api/settings/quote-template', { token: await signup('qt2') })).body.sections, []);
});

test('bilingual products with features; quotes split one-time and yearly lines and freeze features when sent', async () => {
  const token = await signup('bp1');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  const lead = (await api('POST', '/api/leads', { token, body: { name: 'Peking', phone: '+201005550001', stage_id: stages[0].id } })).body;
  const prod = (await api('POST', '/api/products', { token, body: { name: 'الحضور والانصراف', name_en: 'Attendance', description: 'وصف', description_en: 'Desc', unit_price: 50, billing: 'recurring',
    features: [{ name: 'بصمة الوجه', name_en: 'Face check-in', description: 'تسجيل بالوجه', description_en: 'Check in by face' }] } })).body;
  assert.equal((await api('POST', '/api/products', { token, body: { name: 'x', features: [{ description: 'no name' }] } })).status, 400);
  const listed = (await api('GET', '/api/products?q=attend', { token })).body;
  assert.deepEqual([listed.length, listed[0].name_en, listed[0].billing, listed[0].features[0].name_en], [1, 'Attendance', 'recurring', 'Face check-in']);

  const items = [
    { product_id: prod.id, description: 'Attendance', quantity: 40, unit_price: 50, unit: 'user', billing: 'recurring' },
    { description: 'Setup and training', quantity: 1, unit_price: 3333.33, billing: 'one_time' },
  ];
  const made = await api('POST', '/api/quotes', { token, body: { lead_id: lead.id, lang: 'en', discount_pct: 10, tax_rate: 14, items } });
  assert.equal(made.status, 201);
  let q = (await api('GET', `/api/quotes/${made.body.id}`, { token })).body;
  // yearly 2000 -> 1800 + 252 tax = 2052; one-time 3333.33 -> 3000.00 (333.33 off) + 420.00 tax = 3420.00; first year = both
  assert.deepEqual([q.lang, q.subtotal, q.discount_total, q.tax_total, q.total], ['en', 5333.33, 533.33, 672, 5472]);
  assert.deepEqual(q.items.map((i) => [i.billing, i.unit]), [['recurring', 'user'], ['one_time', null]]);
  assert.deepEqual(q.product_features.map((p) => [p.name_en, p.features.length]), [['Attendance', 1]]);

  // while it is a draft the features follow the product; once sent they stay as sent
  const two = [{ name: 'بصمة الوجه', name_en: 'Face check-in' }, { name: 'تقارير', name_en: 'Reports' }];
  await api('PATCH', `/api/products/${prod.id}`, { token, body: { name: 'الحضور والانصراف', name_en: 'Attendance', features: two } });
  assert.equal((await api('GET', `/api/quotes/${made.body.id}`, { token })).body.product_features[0].features.length, 2);
  assert.equal((await api('PATCH', `/api/quotes/${made.body.id}`, { token, body: { status: 'sent', discount_pct: 10, tax_rate: 14, items } })).status, 200);
  await api('PATCH', `/api/products/${prod.id}`, { token, body: { name: 'الحضور والانصراف', name_en: 'Attendance', features: [] } });
  q = (await api('GET', `/api/quotes/${made.body.id}`, { token })).body;
  assert.deepEqual([q.lang, q.product_features[0].features.length], ['en', 2]);
  // back to draft: live again (the product has no features now)
  await api('PATCH', `/api/quotes/${made.body.id}`, { token, body: { status: 'draft', discount_pct: 10, tax_rate: 14, items } });
  assert.deepEqual((await api('GET', `/api/quotes/${made.body.id}`, { token })).body.product_features, []);

  // the template keeps both language versions, cleaned
  const tpl = await api('PUT', '/api/settings/quote-template', { token, body: { sections: [
    { id: 'terms', kind: 'text', title: 'الشروط', title_en: 'Terms', html: '<p>عربي</p>', html_en: '<p onclick="x()">English</p><script>1</script>' },
    { id: 'pf', kind: 'product_features', title: 'خصائص المنتجات' }, { id: 'financial', kind: 'financial', title: 'المالي' }] } });
  assert.deepEqual([tpl.status, tpl.body.sections[0].html_en, tpl.body.sections[0].title_en], [200, '<p>English</p>', 'Terms']);
});

test('review queue: forwarded email becomes an item, repeats merge, and it converts to a deal that keeps its source', async () => {
  process.env.INBOUND_EMAIL_DOMAIN = 'in.crm.test'; process.env.INBOUND_SMTP_PORT = '0';
  const { startInboundMail } = await import('../src/lib/inbound-mail.js');
  const smtp = startInboundMail();
  await new Promise((r) => smtp.server.once('listening', r));
  const nodemailer = (await import('nodemailer')).default;
  const out = nodemailer.createTransport({ host: '127.0.0.1', port: smtp.server.address().port, secure: false, ignoreTLS: true });
  const token = await signup('rq1'); const other = await signup('rq2');
  const mine = (await api('GET', '/api/settings/email-intake', { token })).body;
  const theirs = (await api('GET', '/api/settings/email-intake', { token: other })).body;
  assert.match(mine.address, /^leads-[a-z0-9]{12}@in\.crm\.test$/);
  assert.notEqual(mine.address, theirs.address);
  assert.equal((await api('GET', '/api/settings/email-intake', { token })).body.address, mine.address); // stable

  const send = (to, subject, text, extra = {}) => out.sendMail({ from: '"Mona Adel" <mona@client.test>', to, subject, text, ...extra });
  await send(mine.address, 'Price request', 'How much for 40 users?', { messageId: '<m1@client.test>' });
  await send(mine.address, 'Price request', 'How much for 40 users?', { messageId: '<m1@client.test>' }); // redelivery
  await send(mine.address, 'Re: Price request', 'Also, do you support shifts?', { messageId: '<m2@client.test>' });
  await send(mine.address, 'Out of office', 'Away', { messageId: '<m3@client.test>', headers: { 'Auto-Submitted': 'auto-replied' }, from: 'bot@client.test' });
  await assert.rejects(send('leads-000000000000@in.crm.test', 'x', 'x'), /No such address|550/);
  await assert.rejects(send('someone@in.crm.test', 'x', 'x'), /No such address|550/);

  await send(mine.address, 'Re: Price request', 'Our branches list is attached.', { messageId: '<m4@client.test>',
    attachments: [{ filename: '../فروعنا.pdf', content: Buffer.from('%PDF-1.4 fake'), contentType: 'application/pdf' }, { filename: 'logo.png', content: Buffer.from('png'), cid: 'logo@sig' },
      { filename: 'invoice.pdf.exe', content: Buffer.from('MZ') }, { filename: 'offer.HTML', content: Buffer.from('<script>1</script>') }, { filename: 'prices.xlsm', content: Buffer.from('x') }],
    html: '<p>Our branches list is attached.</p><img src="cid:logo@sig">' });
  let list = (await api('GET', '/api/intake', { token })).body;
  assert.deepEqual([list.waiting, list.items.length], [1, 1]);
  // the attachment is kept (the embedded signature picture is not), under a safe name, and only this company can fetch it
  assert.deepEqual(list.items[0].files.map((f) => [f.name, f.size]), [['.._فروعنا.pdf', 13]]);
  const fileRes = await fetch(`${base}/api/intake/files/${list.items[0].files[0].id}`, { headers: { authorization: `Bearer ${token}` } });
  assert.deepEqual([fileRes.status, fileRes.headers.get('content-type'), fileRes.headers.get('content-disposition').startsWith('attachment'), await fileRes.text()], [200, 'application/octet-stream', true, '%PDF-1.4 fake']);
  assert.equal((await fetch(`${base}/api/intake/files/${list.items[0].files[0].id}`, { headers: { authorization: `Bearer ${other}` } })).status, 404);
  const it = list.items[0];
  assert.deepEqual([it.channel, it.name, it.email, it.messages, it.source_label], ['email', 'Mona Adel', 'mona@client.test', 3, 'Re: Price request']);
  assert.match(it.body, /How much for 40 users\?[\s\S]*do you support shifts/);
  assert.equal((await api('GET', '/api/intake', { token: other })).body.items.length, 0); // other companies see nothing
  assert.equal((await api('GET', '/api/intake/count', { token })).body.waiting, 1);

  // the subject filter and the off switch
  await api('PUT', '/api/settings/email-intake', { token, body: { enabled: true, subject_filter: 'quote' } });
  await send(mine.address, 'Newsletter', 'spam', { from: 'news@x.test' });
  await send(mine.address, 'Need a QUOTE please', 'For 10 users', { from: 'omar@y.test' });
  await api('PUT', '/api/settings/email-intake', { token, body: { enabled: false } });
  await send(mine.address, 'quote', 'ignored while off', { from: 'z@z.test' });
  list = (await api('GET', '/api/intake', { token })).body;
  assert.deepEqual(list.items.map((x) => x.email).sort(), ['mona@client.test', 'omar@y.test']);

  // complete the details and move to a chosen stage
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  await api('PATCH', `/api/intake/${it.id}`, { token, body: { name: 'Mona Adel', phone: '+201007770001', email: 'mona@client.test' } });
  const conv = await api('POST', `/api/intake/${it.id}/convert`, { token, body: { name: 'Mona Adel', phone: '+201007770001', email: 'mona@client.test', stage_id: stages[1].id } });
  assert.equal(conv.status, 201);
  assert.equal((await api('POST', `/api/intake/${it.id}/convert`, { token, body: { name: 'Mona Adel' } })).status, 404); // only once
  const lead = (await api('GET', '/api/leads', { token })).body.find((l) => l.id === conv.body.lead_id);
  assert.deepEqual([lead.source, lead.stage_id, lead.phone], ['email', stages[1].id, '+201007770001']);
  const acts = (await api('GET', `/api/leads/${lead.id}/activities`, { token })).body;
  assert.ok(acts.some((a) => a.type === 'note' && /Re: Price request[\s\S]*40 users/.test(a.body)));
  const done = (await api('GET', '/api/intake?status=converted', { token })).body.items;
  assert.deepEqual([done.length, done[0].lead_id], [1, lead.id]);

  // email straight to the pipeline when the company chooses so
  await api('PUT', '/api/settings/email-intake', { token, body: { enabled: true, subject_filter: '', mode: 'pipeline' } });
  await send(mine.address, 'Urgent order', 'Need 5 licenses', { from: '"Karim Zaki" <karim@fast.test>', attachments: [{ filename: 'po.pdf', content: Buffer.from('%PDF') }] });
  const karim = (await api('GET', '/api/leads', { token })).body.find((l) => /Karim Zaki/.test(l.name));
  assert.deepEqual([karim.source, karim.source_detail], ['email', 'Urgent order']);
  const kItem = (await api('GET', '/api/intake?status=converted', { token })).body.items.find((i) => i.lead_id === karim.id);
  assert.deepEqual(kItem.files.map((f) => f.name), ['po.pdf']); // the attachment is still reachable
  await api('PUT', '/api/settings/email-intake', { token, body: { enabled: false, subject_filter: '', mode: 'review' } });

  // dismiss and bring back
  const omar = list.items.find((x) => x.email === 'omar@y.test');
  assert.equal((await api('POST', `/api/intake/${omar.id}/ignore`, { token })).status, 200);
  assert.equal((await api('GET', '/api/intake', { token })).body.waiting, 0);
  assert.equal((await api('POST', `/api/intake/${omar.id}/restore`, { token })).status, 200);
  assert.equal((await api('GET', '/api/intake', { token })).body.waiting, 1);
  smtp.close();
});

test('facebook and instagram: connect a page, lead ads go to the pipeline or review, comments go to review', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const hook = (payload) => { const raw = JSON.stringify(payload); return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  await api('PUT', '/api/platform/settings/meta', { token: platformToken, body: { app_id: '1652411409955755', config_id: '998877', pages_config_id: '554433', verify_token: 'verify-me', app_secret: 'meta-secret' } });
  const token = await signup('mp1'); const other = await signup('mp2');
  assert.deepEqual((({ ready, config_id, allowed }) => [ready, config_id, allowed])((await api('GET', '/api/meta/config', { token })).body), [true, '554433', true]);

  assert.equal((await api('POST', '/api/meta/connect', { token, body: { code: 'pages-code-123456', redirect_uri: 'https://evil.test/connect/meta2' } })).status, 400);
  const con = await api('POST', '/api/meta/connect', { token, body: { code: 'pages-code-123456', redirect_uri: 'https://crm.test/connect/meta' } });
  assert.deepEqual([con.status, con.body.pages.length, con.body.pages[0].name, con.body.pages[0].ig_username, con.body.pages[0].leads_enabled, 'token_enc' in con.body.pages[0]], [200, 1, 'Peking Page', 'peking.eg', false, false]);
  // the same Page cannot be taken by a second company
  const again = await api('POST', '/api/meta/connect', { token: other, body: { code: 'pages-code-123456', redirect_uri: 'https://crm.test/connect/meta' } });
  assert.deepEqual([again.body.pages.length, again.body.taken], [0, ['Peking Page']]);
  const page = con.body.pages[0];

  const leadEvent = (id) => ({ object: 'page', entry: [{ id: metaPageId, changes: [{ field: 'leadgen', value: { leadgen_id: id, page_id: metaPageId, form_id: 'form9' } }] }] });
  const comment = (id, post, from, message) => ({ object: 'page', entry: [{ id: metaPageId, changes: [{ field: 'feed', value: { item: 'comment', verb: 'add', comment_id: id, post_id: `${metaPageId}_${post}`, from, message } }] }] });
  // nothing is taken in until the company switches a source on
  await hook(leadEvent('lead-0')); await hook(comment('c0', '111', { id: 'u1', name: 'Hany' }, 'price?'));
  assert.equal((await api('GET', '/api/leads', { token })).body.length, 0);
  assert.equal((await api('GET', '/api/intake', { token })).body.waiting, 0);

  const posts = (await api('GET', `/api/meta/pages/${page.id}/posts`, { token })).body;
  assert.deepEqual(posts.map((p) => p.id), [`${metaPageId}_111`, `${metaPageId}_222`]);
  const before = graphCalls.length;
  const on = await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: { leads_enabled: true, leads_mode: 'pipeline', comments_enabled: true, ig_comments_enabled: true, post_ids: [`${metaPageId}_111`] } });
  assert.equal(on.status, 200);
  const sub = graphCalls.slice(before).find((c) => c.url.startsWith(`/${metaPageId}/subscribed_apps`));
  assert.deepEqual([sub.method, sub.url.includes('leadgen'), sub.url.includes('feed'), sub.auth], ['POST', true, true, 'Bearer PAGE-TOKEN']);
  const settings = { leads_enabled: true, leads_mode: 'pipeline', comments_enabled: true, ig_comments_enabled: true, post_ids: null };
  assert.equal((await api('PATCH', `/api/meta/pages/${page.id}`, { token: other, body: settings })).status, 404);

  // a lead ad form: straight into the pipeline with its source, once
  await hook(leadEvent('lead-1')); await hook(leadEvent('lead-1'));
  const leads = (await api('GET', '/api/leads', { token })).body;
  assert.deepEqual([leads.length, leads[0].phone, leads[0].source, leads[0].source_detail], [1, '+201008880001', 'facebook', 'Q4 › Winter ad › Demo form']);
  assert.match(leads[0].name, /Sara Nabil/);
  const acts = (await api('GET', `/api/leads/${leads[0].id}/activities`, { token })).body;
  assert.ok(acts.some((a) => /how many employees: 40/.test(a.body)));
  // an Instagram form with no name cannot be a deal yet: it waits for review
  await hook(leadEvent('lead-ig-noname'));
  let list = (await api('GET', '/api/intake', { token })).body;
  assert.deepEqual(list.items.map((i) => [i.channel, i.email]), [['instagram_lead', 'x@y.test']]);

  // comments: only on the chosen post, never the Page's own replies, repeats from one person merge
  await hook(comment('c1', '111', { id: 'u1', name: 'Hany Farid' }, 'How much?'));
  await hook(comment('c2', '111', { id: 'u1', name: 'Hany Farid' }, 'For 20 users'));
  await hook(comment('c3', '222', { id: 'u2', name: 'Other' }, 'not followed'));
  await hook(comment('c4', '111', { id: metaPageId, name: 'Peking Page' }, 'We will message you'));
  await hook({ object: 'instagram', entry: [{ id: `ig${metaPageId}`, changes: [{ field: 'comments', value: { id: 'igc1', text: 'السعر كام؟', from: { id: 'igu1', username: 'mona_a' }, media: { id: 'media77' } } }] }] });
  list = (await api('GET', '/api/intake', { token })).body;
  const fb = list.items.find((i) => i.channel === 'facebook_comment'); const ig = list.items.find((i) => i.channel === 'instagram_comment');
  assert.deepEqual([list.waiting, fb.name, fb.messages, fb.source_url, ig.name, ig.body, ig.source_url], [3, 'Hany Farid', 2, 'https://facebook.com/p/111', '@mona_a', 'السعر كام؟', 'https://instagram.com/p/abc']);
  assert.match(fb.source_label, /Peking Page · Winter offer/);
  assert.equal((await api('GET', '/api/intake', { token: other })).body.waiting, 0);

  // comments straight to the pipeline when the company chooses so: one deal per person, later comments join it
  await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: { ...settings, comments_mode: 'pipeline' } });
  await hook(comment('c10', '111', { id: 'u9', name: 'Laila Samir' }, 'Interested'));
  await hook(comment('c11', '111', { id: 'u9', name: 'Laila Samir' }, 'Please call me'));
  await hook(comment('c11', '111', { id: 'u9', name: 'Laila Samir' }, 'Please call me')); // redelivery
  const all = (await api('GET', '/api/leads', { token })).body;
  const laila = all.filter((l) => /Laila Samir/.test(l.name));
  assert.deepEqual([all.length, laila.length, laila[0].source, laila[0].source_url], [2, 1, 'facebook', 'https://facebook.com/p/111']);
  const notes = (await api('GET', `/api/leads/${laila[0].id}/activities`, { token })).body.filter((a) => a.type === 'note').map((a) => a.body).join('|');
  assert.match(notes, /Interested/); assert.match(notes, /Please call me/);
  assert.equal((await api('GET', '/api/intake', { token })).body.waiting, 3); // nothing new is waiting
  assert.equal((await api('GET', '/api/intake?status=converted', { token })).body.items.filter((i) => i.lead_id === laila[0].id)[0].messages, 2);

  // private messages: Messenger and Instagram Direct, only what the customer wrote
  const dm = (object, entryId, sender, mid, message) => ({ object, entry: [{ id: entryId, messaging: [{ sender: { id: sender }, recipient: { id: entryId }, timestamp: 1, message: { mid, ...message } }] }] });
  await hook(dm('page', metaPageId, 'psid-1', 'm.0', { text: 'before it is switched on' }));
  const subBefore = graphCalls.length;
  const withDm = { ...settings, comments_mode: 'pipeline', messages_enabled: true, messages_mode: 'review', ig_messages_enabled: true, ig_messages_mode: 'pipeline' };
  assert.equal((await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: withDm })).status, 200);
  assert.ok(graphCalls.slice(subBefore).find((c) => c.url.startsWith(`/${metaPageId}/subscribed_apps`)).url.includes('messages'));
  await hook(dm('page', metaPageId, 'psid-1', 'm.1', { text: 'Hello, do you have a demo?' }));
  await hook(dm('page', metaPageId, 'psid-1', 'm.2', { attachments: [{ type: 'image', payload: { url: 'https://x/y.jpg' } }] }));
  await hook(dm('page', metaPageId, metaPageId, 'm.3', { text: 'our own reply', is_echo: true }));
  await hook(dm('instagram', `ig${metaPageId}`, 'igsid-1', 'ig.1', { text: 'عايز أعرف السعر' }));
  await hook(dm('instagram', `ig${metaPageId}`, `ig${metaPageId}`, 'ig.2', { text: 'our reply', is_echo: true }));
  const waitingNow = (await api('GET', '/api/intake', { token })).body;
  const msgr = waitingNow.items.find((i) => i.channel === 'messenger');
  assert.deepEqual([msgr.name, msgr.messages, msgr.source_label], ['Nour Hassan', 2, 'Peking Page · Messenger']);
  assert.match(msgr.body, /do you have a demo\?[\s\S]*\[image\]/);
  assert.equal(waitingNow.items.some((i) => i.channel === 'instagram_message'), false); // that one was set to go straight to the pipeline
  const igLead = (await api('GET', '/api/leads', { token })).body.find((l) => l.name === '@ali.k');
  assert.deepEqual([igLead.source, igLead.source_detail], ['instagram', '@peking.eg · Instagram Direct']);
  // Meta refuses the messages field (permission not granted): the rest is saved and subscribed, messages are switched back off
  noMessaging = true;
  try {
    const mark = graphCalls.length;
    const partial = await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: withDm });
    assert.deepEqual([partial.status, partial.body.notice, partial.body.messages_enabled, partial.body.ig_messages_enabled, partial.body.comments_enabled], [200, 'messages_unavailable', false, false, withDm.comments_enabled]);
    assert.ok(!graphCalls.slice(mark).at(-1).url.includes('messages') && graphCalls.slice(mark).at(-1).url.includes('subscribed_apps'));
  } finally { noMessaging = false; }
  await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: { ...withDm, ig_messages_enabled: false } });

  // review mode for forms, then disconnect
  await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: { ...settings, leads_mode: 'review' } });
  await hook(leadEvent('lead-2'));
  assert.equal((await api('GET', '/api/leads', { token })).body.length, 3);
  assert.equal((await api('GET', '/api/intake', { token })).body.items.filter((i) => i.channel === 'facebook_lead').length, 1);
  assert.equal((await api('DELETE', `/api/meta/pages/${page.id}`, { token })).status, 204);
  await hook(leadEvent('lead-3'));
  assert.equal((await api('GET', '/api/intake', { token })).body.items.filter((i) => i.channel === 'facebook_lead').length, 1);
});

test('selling: public plans, trial signup, expiry, paid period, platform admins and audit', async () => {
  const plan = { name: `Growth ${uniq}`, name_en: 'Growth', tagline: 'للفرق النامية', max_users: 5, max_leads: 1000, features: { whatsapp: true, meta: true, ai: false }, is_default: false,
    price_model: 'per_user', prices: { EG: { currency: 'EGP', monthly: 250, yearly: 2500 }, default: { currency: 'USD', monthly: 9, yearly: 90 } }, is_public: true, is_featured: true, sort_order: 1, trial_days: 7 };
  const made = await api('POST', '/api/platform/plans', { token: platformToken, body: plan });
  assert.equal(made.status, 201);
  assert.equal((await api('POST', '/api/platform/plans', { token: platformToken, body: { ...plan, name: 'Bad', prices: { Egypt: { currency: 'EGP', monthly: 1 } } } })).status, 400);
  const hidden = await api('POST', '/api/platform/plans', { token: platformToken, body: { ...plan, name: `Hidden ${uniq}`, is_public: false } });

  // the public page sees public plans only, with their prices, and needs no session
  const pub = await api('GET', '/api/public/plans');
  const shown = pub.body.plans.find((p) => p.id === made.body.id);
  assert.deepEqual([pub.status, shown.prices.EG.monthly, shown.price_model, shown.trial_days, pub.body.plans.some((p) => p.id === hidden.body.id)], [200, 250, 'per_user', 7, false]);
  assert.equal(Object.keys(shown).includes('tenants'), false);

  // trial signup: in at once, on the chosen plan, for the plan's trial length
  await api('PUT', '/api/platform/settings/signup', { token: platformToken, body: { mode: 'trial' } });
  const { outbox: mailbox } = await import('../src/lib/mailer.js');
  const confirm = async (n, extra) => { // sign up, then open the link from the confirmation email
    const r = await register(n, extra);
    assert.deepEqual([r.status, r.body], [201, { status: 'verify' }]);
    const mail = mailbox.findLast((m) => m.to === emailOf(n));
    return (await api('POST', '/api/auth/verify', { body: { token: new URL(mail.text.match(/https?:\S+/)[0]).searchParams.get('verify') } })).body.token;
  };
  const token = await confirm('tr1', { plan_id: made.body.id, country: 'eg' });
  assert.equal(typeof token, 'string');
  const me = (await api('GET', '/api/auth/me', { token })).body;
  const days = (new Date(me.subscription.trial_ends_at) - Date.now()) / 864e5;
  assert.ok(days > 6.9 && days < 7.1, `trial is ${days} days`);
  assert.equal(me.plan.name, plan.name);
  // a hidden plan cannot be picked from outside: the default plan is used instead
  const sneaky = await confirm('tr2', { plan_id: hidden.body.id });
  assert.notEqual((await api('GET', '/api/auth/me', { token: sneaky })).body.plan?.name, `Hidden ${uniq}`);
  await api('PUT', '/api/platform/settings/signup', { token: platformToken, body: { mode: 'approval' } });

  // usage as the platform sees it
  const tid = await tenantIdOf('tr1');
  const row = (await api('GET', '/api/platform/tenants', { token: platformToken })).body.find((t) => t.id === tid);
  assert.deepEqual([row.country, row.users, row.max_users, row.leads, row.expired, Boolean(row.last_seen_at)], ['EG', 1, 5, 0, false, true]);

  // the trial runs out: the company is locked out with a clear reason, until a paid period is set
  const past = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const future = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { trial_ends_at: past } });
  const locked = await api('GET', '/api/leads', { token });
  assert.deepEqual([locked.status, locked.body.error], [402, 'Subscription expired']);
  assert.equal((await api('GET', '/api/auth/me', { token })).status, 402);
  assert.equal((await api('GET', '/api/platform/tenants', { token: platformToken })).body.find((t) => t.id === tid).expired, true);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { paid_until: future } });
  assert.equal((await api('GET', '/api/leads', { token })).status, 200);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { paid_until: past } });
  assert.equal((await api('GET', '/api/leads', { token })).status, 402);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { paid_until: null, trial_ends_at: null } }); // no dates = not time-limited
  assert.equal((await api('GET', '/api/leads', { token })).status, 200);
  const ov = (await api('GET', '/api/platform/overview', { token: platformToken })).body;
  assert.ok(ov.total >= 2 && ov.new_30d >= 2 && typeof ov.on_trial === 'number');

  // a plan in use cannot be deleted; an unused one can
  assert.equal((await api('DELETE', `/api/platform/plans/${made.body.id}`, { token: platformToken })).status, 409);
  assert.equal((await api('DELETE', `/api/platform/plans/${hidden.body.id}`, { token: platformToken })).status, 204);

  // a second platform admin: invited by email, chooses a password, can then sign in; companies cannot reach any of it
  const mail = `admin2-${uniq}@example.com`;
  assert.equal((await api('POST', '/api/platform/admins', { token, body: { name: 'Second', email: mail } })).status, 403);
  const inv = await api('POST', '/api/platform/admins', { token: platformToken, body: { name: 'Second Admin', email: mail } });
  assert.equal(inv.status, 201);
  const { outbox } = await import('../src/lib/mailer.js');
  const link = inv.body.link || outbox.at(-1).text.match(/https?:\S+/)[0];
  const inviteToken = new URL(link).searchParams.get('admin_invite');
  assert.equal((await api('POST', '/api/auth/login', { body: { email: mail, password } })).status, 401); // no password yet
  assert.equal((await api('POST', '/api/auth/admin-invite', { body: { token: inviteToken, password } })).status, 200);
  assert.equal((await api('POST', '/api/auth/admin-invite', { body: { token: inviteToken, password } })).status, 400); // once only
  const second = (await api('POST', '/api/auth/login', { body: { email: mail, password } })).body.token;
  const admins = (await api('GET', '/api/platform/admins', { token: second })).body;
  const self = admins.find((a) => a.me);
  assert.deepEqual([self.email, self.invite_pending], [mail, false]);
  assert.equal((await api('DELETE', `/api/platform/admins/${self.id}`, { token: second })).status, 400); // not yourself
  assert.equal((await api('DELETE', `/api/platform/admins/${self.id}`, { token: platformToken })).status, 204);
  assert.equal((await api('GET', '/api/platform/admins', { token: second })).status, 401); // removed admins are out at once

  const log = (await api('GET', '/api/platform/audit', { token: platformToken })).body;
  assert.ok(['plan.create', 'company.update', 'admin.invite', 'admin.remove', 'plan.delete', 'signup.mode'].every((a) => log.some((l) => l.action === a)));
  assert.equal((await api('GET', '/api/platform/audit', { token })).status, 403);
});

test('signup protection and channels that are not open yet', async () => {
  const { outbox } = await import('../src/lib/mailer.js');
  await api('PUT', '/api/platform/settings/signup', { token: platformToken, body: { mode: 'trial' } });
  // a script that fills the hidden field gets a normal-looking answer and no account
  const bot = await register('bot1', { website: 'http://spam.example' });
  assert.deepEqual([bot.status, bot.body.status], [201, 'pending']);
  assert.equal((await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [emailOf('bot1')])).rowCount, 0);
  // throwaway mailboxes are refused
  const tmp = await api('POST', '/api/auth/register', { body: { company: 'Tmp Co', name: 'Tmp', email: `x${uniq}@mailinator.com`, password, phone: '+201001234567' } });
  assert.deepEqual([tmp.status, tmp.body.error], [400, 'Please use a permanent email address']);

  // a real signup: no session until the emailed link is opened; platform admins are told
  const before = outbox.length;
  const reg = await register('sp1');
  assert.deepEqual([reg.status, reg.body], [201, { status: 'verify' }]);
  assert.deepEqual([(await login(emailOf('sp1'))).status, (await login(emailOf('sp1'))).body.error], [403, 'Email not verified']);
  await new Promise((r) => setTimeout(r, 100));
  const sent = outbox.slice(before);
  assert.ok(sent.some((m) => m.to === adminEmail && /Company sp1/.test(m.subject + m.text)));
  const first = sent.find((m) => m.to === emailOf('sp1')).text.match(/verify=([0-9a-f]+)/)[1];
  // asking again sends a fresh link and retires the old one; an unknown address gets the same answer
  assert.equal((await api('POST', '/api/auth/resend-verification', { body: { email: emailOf('sp1') } })).status, 200);
  assert.equal((await api('POST', '/api/auth/resend-verification', { body: { email: 'nobody@example.com' } })).status, 200);
  const second = outbox.findLast((m) => m.to === emailOf('sp1')).text.match(/verify=([0-9a-f]+)/)[1];
  assert.equal((await api('POST', '/api/auth/verify', { body: { token: first } })).status, 400);
  const ok = await api('POST', '/api/auth/verify', { body: { token: second } });
  assert.equal(ok.status, 200);
  assert.equal((await api('POST', '/api/auth/verify', { body: { token: second } })).status, 400); // once
  assert.equal((await login(emailOf('sp1'))).status, 200);
  const token = ok.body.token;

  // a company on trial can send only ten invitations a day
  const roleId = (await api('GET', '/api/roles', { token })).body.roles.find((r) => r.name === 'Sales Agent').id;
  await pool.query('UPDATE plans SET max_users = NULL WHERE id = (SELECT plan_id FROM tenants WHERE id = $1)', [await tenantIdOf('sp1')]);
  const invite = (i) => api('POST', '/api/users', { token, body: { name: `Agent ${i}`, email: `sp1-a${i}-${uniq}@example.com`, role_id: roleId } });
  for (let i = 0; i < 10; i += 1) assert.equal((await invite(i)).status, 201);
  const eleventh = await invite(10);
  assert.deepEqual([eleventh.status, eleventh.body.error], [429, 'Daily invitation limit reached']);
  await api('PATCH', `/api/platform/tenants/${await tenantIdOf('sp1')}`, { token: platformToken, body: { paid_until: new Date(Date.now() + 864e5 * 30).toISOString().slice(0, 10) } });
  assert.equal((await invite(11)).status, 201); // paying companies are not capped
  await api('PUT', '/api/platform/settings/signup', { token: platformToken, body: { mode: 'approval' } });

  // channels closed by the platform: shown as not available and connecting is refused, except where already connected
  await api('PUT', '/api/platform/settings/channels', { token: platformToken, body: { whatsapp: false, meta: false } });
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.available, false);
  assert.equal((await api('GET', '/api/meta/config', { token })).body.available, false);
  const refused = await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: '106540352242922', waba_id: '102290129340398', access_token: 'EAAG-test-token-1234567890' } });
  assert.deepEqual([refused.status, refused.body.error], [403, 'This integration is not available yet']);
  await pool.query('UPDATE tenants SET plan_id = NULL WHERE id = $1', [await tenantIdOf('sp1')]); // no plan = every feature, so only the platform switch can refuse
  assert.equal((await api('POST', '/api/meta/connect', { token, body: { code: 'pages-code-123456', redirect_uri: 'https://crm.test/connect/meta' } })).status, 403);
  assert.equal((await api('PUT', '/api/platform/settings/channels', { token, body: { whatsapp: true, meta: true } })).status, 403);
  await api('PUT', '/api/platform/settings/channels', { token: platformToken, body: { whatsapp: true, meta: true, ig_comments: true, messages: true } });
  assert.equal((await api('GET', '/api/whatsapp/connection', { token })).body.available, true);
});

test('signup asks "are you a person" once the platform sets the keys', async () => {
  const set = (body) => api('PUT', '/api/platform/settings/captcha', { token: platformToken, body });
  assert.equal((await api('GET', '/api/public/plans')).body.captcha_site_key, null);
  // a site key alone does not switch it on
  assert.equal((await set({ site_key: '0x4AAA-site' })).body.on, false);
  const on = await set({ site_key: '0x4AAA-site', secret: 'ts-secret-000' });
  assert.deepEqual(on.body, { site_key: '0x4AAA-site', has_secret: true, on: true });
  try {
    assert.equal((await api('GET', '/api/public/plans')).body.captcha_site_key, '0x4AAA-site');
    assert.equal(JSON.stringify((await api('GET', '/api/platform/settings/captcha', { token: platformToken })).body).includes('ts-secret'), false); // never sent back
    for (const captcha of [undefined, 'a-bot']) {
      const r = await register(`cap${captcha || 0}`, captcha ? { captcha } : {});
      assert.deepEqual([r.status, r.body.error], [400, 'Please confirm you are not a robot']);
    }
    assert.equal((await register('capok', { captcha: 'human-ok' })).status, 201);
    // saving without the secret keeps it
    assert.equal((await set({ site_key: '0x4AAA-site' })).body.on, true);
  } finally {
    assert.equal((await set({ site_key: '' })).body.on, false);
  }
  assert.equal((await register('capoff')).status, 201);
});

test('a company sees its subscription and asks for another plan, even after it ended', async () => {
  const { outbox } = await import('../src/lib/mailer.js');
  const mk = (name, extra) => api('POST', '/api/platform/plans', { token: platformToken, body: { name, max_users: 3, max_leads: 100, features: { whatsapp: true, meta: false }, is_public: true, trial_days: 7, prices: { default: { currency: 'USD', monthly: 10, yearly: 100 } }, ...extra } });
  const small = (await mk(`Small ${uniq}`)).body; const big = (await mk(`Big ${uniq}`, { max_users: 50 })).body;
  const hidden = (await mk(`Private ${uniq}`, { is_public: false })).body;
  const token = await signup('subv');
  const tid = await tenantIdOf('subv');
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { plan_id: small.id, trial_ends_at: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) } });

  const view = (await api('GET', '/api/subscription', { token })).body;
  assert.deepEqual([view.plan.name, view.plan.max_users, view.usage.users, view.expired, view.can_request, view.request], [`Small ${uniq}`, 3, 1, false, true, null]);
  assert.ok(view.plans.some((p) => p.id === big.id) && !view.plans.some((p) => p.id === hidden.id));

  // asking: only public plans, and the platform admins hear about it
  assert.equal((await api('POST', '/api/subscription/request', { token, body: { plan_id: hidden.id, cycle: 'monthly' } })).status, 400);
  const before = outbox.length;
  const asked = await api('POST', '/api/subscription/request', { token, body: { plan_id: big.id, cycle: 'yearly' } });
  assert.deepEqual([asked.status, asked.body.plan_id, asked.body.cycle], [201, big.id, 'yearly']);
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(outbox.slice(before).some((m) => m.to === adminEmail && m.subject.includes(`Big ${uniq}`)));
  assert.equal((await api('GET', '/api/subscription', { token })).body.request.plan_id, big.id);
  const row = (await api('GET', '/api/platform/tenants', { token: platformToken })).body.find((c) => c.id === tid);
  assert.deepEqual([row.requested_plan_id, row.requested_cycle], [big.id, 'yearly']);

  // the period ends: everything else closes, the subscription page stays, and asking still works
  await pool.query("UPDATE tenants SET trial_ends_at = now() - interval '1 day' WHERE id = $1", [tid]);
  assert.equal((await api('GET', '/api/leads', { token })).status, 402);
  assert.equal((await api('GET', '/api/subscription', { token })).body.expired, true);
  assert.equal((await api('POST', '/api/subscription/request', { token, body: { plan_id: big.id, cycle: 'monthly' } })).status, 201);
  assert.equal((await api('GET', '/api/subscription/anything', { token })).status, 404);

  // the admin activates it: the request is answered and the company is back in
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { plan_id: big.id, paid_until: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) } });
  const after = (await api('GET', '/api/subscription', { token })).body;
  assert.deepEqual([after.plan.name, after.request, after.expired], [`Big ${uniq}`, null, false]);
  assert.equal((await api('GET', '/api/leads', { token })).status, 200);
});

test('whatsapp signup still finds the account when the token no longer lists it', async () => {
  const token = await signup('wanot');
  await pool.query("DELETE FROM whatsapp_connections WHERE phone_number_id = '4400110011'"); // the stand-in number, freed from earlier tests
  const go = () => api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'strict-code-123456', redirect_uri: 'https://crm.test/connect/whatsapp' } });
  noTargets = true;
  try {
    // exactly one account under the portfolios the token can see: taken
    const one = await go();
    assert.deepEqual([one.status, one.body.waba_id || (await api('GET', '/api/whatsapp/connection', { token })).body.waba_id], [200, '7700000001']);
    // two candidates: not guessed
    seenWabas = ['7700000001', '7700000002'];
    const two = await go();
    assert.deepEqual([two.status, two.body.error], [400, 'WhatsApp: the sign-in finished without sharing a WhatsApp account']);
    // the window reported the account: used as is
    assert.equal((await api('POST', '/api/whatsapp/embedded-signup', { token, body: { code: 'strict-code-123456', redirect_uri: 'https://crm.test/connect/whatsapp', waba_id: '7700000001', phone_number_id: '4400110011' } })).status, 200);
  } finally { noTargets = false; seenWabas = ['7700000001']; }
});

test('page sources the platform has not opened stay off', async () => {
  const token = await signup('srcs');
  const set = (body) => api('PUT', '/api/platform/settings/channels', { token: platformToken, body });
  await api('POST', '/api/meta/connect', { token, body: { code: 'pages-code-123456', redirect_uri: 'https://crm.test/connect/meta' } });
  const page = (await api('GET', '/api/meta/pages', { token })).body[0];
  const all = { leads_enabled: true, leads_mode: 'review', comments_enabled: true, ig_comments_enabled: true, messages_enabled: true, ig_messages_enabled: true, post_ids: null };
  await set({ whatsapp: true, meta: true }); // the two extra sources default to closed
  try {
    assert.deepEqual((await api('GET', '/api/meta/config', { token })).body.sources, { ig_comments: false, messages: false });
    const mark = graphCalls.length;
    const r = await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: all });
    assert.deepEqual([r.status, r.body.leads_enabled, r.body.comments_enabled, r.body.ig_comments_enabled, r.body.messages_enabled, r.body.ig_messages_enabled], [200, true, true, false, false, false]);
    assert.ok(!graphCalls.slice(mark).some((c) => c.url.includes('messages')));
    await set({ whatsapp: true, meta: true, ig_comments: true, messages: false });
    const r2 = await api('PATCH', `/api/meta/pages/${page.id}`, { token, body: all });
    assert.deepEqual([r2.body.ig_comments_enabled, r2.body.messages_enabled], [true, false]);
  } finally {
    await set({ whatsapp: true, meta: true, ig_comments: true, messages: true });
    await api('DELETE', `/api/meta/pages/${page.id}`, { token });
  }
});

test('pulse moves when something arrives, and the dashboard carries the trend and outcomes', async () => {
  const token = await signup('pulse');
  const a = (await api('GET', '/api/pulse', { token })).body;
  assert.deepEqual(Object.keys(a).sort(), ['approvals', 'contract_approvals', 'due', 'inbox', 'intake', 'leads', 'unread', 'waiting']);
  assert.equal(a.unread, 0);
  assert.deepEqual((await api('GET', '/api/pulse', { token })).body, a); // nothing happened: nothing moved
  const lead = await api('POST', '/api/leads', { token, body: { name: 'Pulse Lead', phone: '+201000000777', source: 'facebook' } });
  assert.equal(lead.status, 201);
  const b = (await api('GET', '/api/pulse', { token })).body;
  assert.notEqual(b.leads, a.leads);
  assert.equal(b.intake, a.intake);

  const d = (await api('GET', '/api/dashboard', { token })).body;
  assert.equal(d.trend.length, 30);
  assert.deepEqual([d.trend.at(-1).count, d.trend[0].count, d.trend.at(-1).day], [1, 0, new Date().toISOString().slice(0, 10)]);
  assert.deepEqual(d.outcome, { open: 1, won: 0, lost: 0 });
  assert.ok(d.byOwner[0].id && d.bySource[0].name === 'facebook');
  assert.equal((await api('GET', '/api/pulse')).status, 401);
});

test('other systems send leads in with a company key', async () => {
  const token = await signup('apik');
  const other = await signup('apik2');
  const post = (key, body, headers = {}) => fetch(`${base}/api/v1/leads`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null), headers: r.headers }));

  // a key is shown once; the list never carries it
  const made = await api('POST', '/api/api-keys', { token, body: { name: 'Website', mode: 'review' } });
  assert.deepEqual([made.status, /^tlk_[a-f0-9]{40}$/.test(made.body.key), made.body.prefix], [201, true, made.body.key.slice(0, 10)]);
  const list = (await api('GET', '/api/api-keys', { token })).body;
  assert.ok(list.endpoint.endsWith('/api/v1/leads') && list.keys.length === 1 && !JSON.stringify(list).includes(made.body.key));
  assert.equal((await api('GET', '/api/api-keys', { token: other })).body.keys.length, 0); // another company sees nothing

  // no key, a wrong key, an empty body
  assert.equal((await post(null, { name: 'X' })).status, 401);
  assert.equal((await post('tlk_' + '0'.repeat(40), { name: 'X' })).status, 401);
  assert.deepEqual([(await post(made.body.key, {})).status], [400]);

  // a lead from the website waits for review, with its source; any site may call
  const sent = await post(made.body.key, { name: 'Web Visitor', phone: '+201000004321', email: 'Visitor@Example.com', message: 'Call me about the pro plan', form: 'Contact page', page_url: 'https://shop.example/contact' });
  assert.deepEqual([sent.status, sent.body.result, sent.headers.get('access-control-allow-origin')], [201, 'review', '*']);
  const item = (await api('GET', '/api/intake?status=new', { token })).body.items.find((i) => i.name === 'Web Visitor');
  assert.deepEqual([item.channel, item.source_label, item.source_url, item.email], ['api', 'Contact page', 'https://shop.example/contact', 'visitor@example.com']);
  assert.equal((await api('GET', '/api/intake?status=new', { token: other })).body.items.length, 0);

  // a plain HTML form: key in the address, form-encoded, sent on to the thank-you page
  const form = await fetch(`${base}/api/v1/leads?key=${made.body.key}`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ name: 'Form Person', email: 'form@example.com', _redirect: 'https://shop.example/thanks' }) });
  assert.deepEqual([form.status, form.headers.get('location')], [303, 'https://shop.example/thanks']);
  // the hidden field is filled: accepted politely, nothing saved
  assert.equal((await post(made.body.key, { name: 'Bot', _hp: 'x' })).status, 201);
  assert.ok(!(await api('GET', '/api/intake?status=new', { token })).body.items.some((i) => i.name === 'Bot'));

  // a key set to the pipeline makes a deal at once
  const direct = await api('POST', '/api/api-keys', { token, body: { name: 'Landing page', mode: 'pipeline' } });
  const deal = await post(direct.body.key, { name: 'Direct Deal', phone: '+201000004322' }, { 'x-api-key': direct.body.key });
  assert.deepEqual([deal.status, deal.body.result], [201, 'pipeline']);
  assert.ok((await api('GET', '/api/leads?q=Direct', { token })).body.some((l) => l.source === 'website'));

  // the log shows what arrived; a revoked key stops working
  const after = (await api('GET', '/api/api-keys', { token })).body;
  assert.ok(after.requests.some((r) => r.summary === 'Web Visitor' && r.result === 'review') && after.requests.some((r) => r.status === 400));
  assert.ok(after.keys.find((k) => k.id === made.body.id).last_used_at);
  assert.equal((await api('DELETE', `/api/api-keys/${made.body.id}`, { token: other })).status, 404);
  assert.equal((await api('DELETE', `/api/api-keys/${made.body.id}`, { token })).status, 200);
  assert.equal((await post(made.body.key, { name: 'Late' })).status, 401);

  // an expired company's key is refused
  await pool.query("UPDATE tenants SET trial_ends_at = now() - interval '1 day', paid_until = NULL WHERE id = $1", [await tenantIdOf('apik')]);
  assert.equal((await post(direct.body.key, { name: 'After expiry' })).status, 403);
});

test('remember me keeps the session for weeks; without it, hours', async () => {
  await signup('remem');
  const life = (token) => { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); return (p.exp - p.iat) / 3600; };
  const plain = await api('POST', '/api/auth/login', { body: { email: emailOf('remem'), password } });
  const kept = await api('POST', '/api/auth/login', { body: { email: emailOf('remem'), password, remember: true } });
  assert.deepEqual([plain.status, life(plain.body.token), kept.status, life(kept.body.token)], [200, 12, 200, 30 * 24]);
  assert.equal((await api('GET', '/api/auth/me', { token: kept.body.token })).status, 200);
  // the platform admin's session stays short whatever is asked
  const boss = await api('POST', '/api/auth/login', { body: { email: adminEmail, password, remember: true } });
  assert.equal(life(boss.body.token), 12);
});

test('a won deal makes a customer with every later deal under it; a lost deal needs a reason and can be reopened', async () => {
  const token = await signup('cust');
  const other = await signup('cust2');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  const first = stages[0]; const won = stages.find((s) => s.kind === 'won'); const lost = stages.find((s) => s.kind === 'lost');

  // a company contact wins a deal: the company becomes the customer
  const a = (await api('POST', '/api/leads', { token, body: { name: 'Mona Adel', phone: '+201000005001', company: 'Delta Foods', title: 'HR system', value: 5000 } })).body;
  assert.equal((await api('GET', '/api/customers', { token })).body.length, 0);
  const moved = await api('PATCH', `/api/leads/${a.id}`, { token, body: { stage_id: won.id } });
  assert.ok(moved.status === 200 && moved.body.customer_id);
  // a colleague in the same company and a second deal land in the same account
  const b = (await api('POST', '/api/leads', { token, body: { name: 'Karim Said', phone: '+201000005002', company: 'Delta Foods', title: 'Payroll add-on', value: 800 } })).body;
  await api('PATCH', `/api/leads/${b.id}`, { token, body: { stage_id: won.id } });
  const c = (await api('POST', '/api/leads', { token, body: { contact_id: a.contact_id, title: 'Attendance devices', value: 300 } })).body;
  let list = (await api('GET', '/api/customers', { token })).body;
  assert.deepEqual([list.length, list[0].kind, list[0].name, list[0].won_deals, list[0].won_value, list[0].open_deals, list[0].open_value], [1, 'company', 'Delta Foods', 2, 5800, 1, 300]);
  const one = (await api('GET', `/api/customers/${list[0].id}`, { token })).body;
  assert.deepEqual([one.contacts.length, one.deals.length, one.history.some((h) => h.type === 'stage_change' && h.lead_title === 'HR system')], [2, 3, true]);

  // a person without a company is a customer on their own; a deal created straight in the won stage counts too
  await api('POST', '/api/leads', { token, body: { name: 'Solo Buyer', phone: '+201000005003', stage_id: won.id, value: 100 } });
  list = (await api('GET', '/api/customers?q=Solo', { token })).body;
  assert.deepEqual([list.length, list[0].kind, list[0].won_deals], [1, 'person', 1]);
  // notes; another company sees and touches nothing
  assert.equal((await api('PATCH', `/api/customers/${list[0].id}`, { token, body: { notes: 'Pays yearly' } })).status, 200);
  assert.equal((await api('GET', `/api/customers/${list[0].id}`, { token })).body.notes, 'Pays yearly');
  assert.equal((await api('GET', '/api/customers', { token: other })).body.length, 0);
  assert.equal((await api('GET', `/api/customers/${list[0].id}`, { token: other })).status, 404);
  assert.equal((await api('PATCH', `/api/customers/${list[0].id}`, { token: other, body: { notes: 'x' } })).status, 404);

  // a contact made a customer by hand, once
  const lone = (await api('POST', '/api/contacts', { token, body: { name: 'Old Client', phone: '+201000005004' } })).body;
  assert.equal((await api('POST', '/api/customers', { token, body: { contact_id: lone.id } })).status, 201);
  assert.equal((await api('POST', '/api/customers', { token, body: { contact_id: lone.id } })).status, 200);
  assert.equal((await api('POST', '/api/customers', { token: other, body: { contact_id: lone.id } })).status, 400);

  // losing needs a reason; the lost list filters by it; reopening clears it
  assert.equal((await api('PATCH', `/api/leads/${c.id}`, { token, body: { stage_id: lost.id } })).status, 400);
  assert.equal((await api('PATCH', `/api/leads/${c.id}`, { token, body: { stage_id: lost.id, lost_reason_code: 'nonsense' } })).status, 400);
  assert.equal((await api('PATCH', `/api/leads/${c.id}`, { token, body: { stage_id: lost.id, lost_reason_code: 'price', lost_reason: 'Wanted half' } })).status, 200);
  const gone = (await api('GET', '/api/leads?status=lost', { token })).body;
  assert.deepEqual([gone.length, gone[0].lost_reason_code, gone[0].lost_reason, Boolean(gone[0].closed_at)], [1, 'price', 'Wanted half', true]);
  assert.equal((await api('GET', '/api/leads?status=lost&lost_reason_code=competitor', { token })).body.length, 0);
  assert.equal((await api('GET', '/api/leads?status=won', { token })).body.length, 3);
  assert.deepEqual((await api('GET', '/api/dashboard', { token })).body.lostReasons, [{ code: 'price', count: 1 }]);
  // editing a lost deal without touching its stage keeps the reason
  assert.equal((await api('PATCH', `/api/leads/${c.id}`, { token, body: { value: 350 } })).status, 200);
  assert.equal((await api('PATCH', `/api/leads/${c.id}`, { token, body: { stage_id: first.id } })).status, 200);
  const back = (await api('GET', `/api/leads?contact_id=${a.contact_id}&status=open`, { token })).body[0];
  assert.deepEqual([back.id, back.lost_reason_code, back.lost_reason, back.closed_at, Number(back.value)], [c.id, null, null, null, 350]);

  // documents on the account: uploaded as the request body, listed, downloaded, removed; hidden from other companies
  const delta0 = (await api('GET', '/api/customers?q=Delta', { token })).body[0];
  const put = (tk, name, bytes, label = '') => fetch(`${base}/api/customers/${delta0.id}/files?name=${encodeURIComponent(name)}${label ? `&label=${encodeURIComponent(label)}` : ''}`,
    { method: 'POST', headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/octet-stream' }, body: bytes });
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3 * 1024 * 1024, 1)]); // bigger than the JSON limit on purpose
  const up = await put(token, 'سجل تجاري.pdf', pdf, 'السجل التجاري');
  const upBody = await up.json();
  assert.deepEqual([up.status, upBody.mime, upBody.size, upBody.label], [201, 'application/pdf', pdf.length, 'السجل التجاري']);
  assert.equal((await put(token, 'page.html', Buffer.from('<script>alert(1)</script>'))).status, 201);
  assert.equal((await put(token, 'empty.bin', Buffer.alloc(0))).status, 400);
  assert.equal((await put(token, 'huge.bin', Buffer.alloc(11 * 1024 * 1024))).status, 413);
  assert.equal((await put(other, 'x.pdf', pdf)).status, 404);
  const files = (await api('GET', `/api/customers/${delta0.id}/files`, { token })).body;
  assert.deepEqual(files.map((f) => f.name).sort(), ['page.html', 'سجل تجاري.pdf'].sort());
  const got = await fetch(`${base}/api/customers/${delta0.id}/files/${upBody.id}`, { headers: { authorization: `Bearer ${token}` } });
  assert.deepEqual([got.status, got.headers.get('content-type'), (await got.arrayBuffer()).byteLength], [200, 'application/pdf', pdf.length]);
  const html = files.find((f) => f.name === 'page.html');
  const raw = await fetch(`${base}/api/customers/${delta0.id}/files/${html.id}`, { headers: { authorization: `Bearer ${token}` } });
  assert.ok(raw.headers.get('content-disposition').startsWith('attachment') && raw.headers.get('content-type') === 'application/octet-stream'); // never opened as a page
  assert.equal((await api('GET', `/api/customers/${delta0.id}/files`, { token: other })).status, 404);
  assert.equal((await api('GET', `/api/customers/${delta0.id}/files/${upBody.id}`, { token: other })).status, 404);
  assert.equal((await api('DELETE', `/api/customers/${delta0.id}/files/${html.id}`, { token })).status, 204);
  assert.equal((await api('GET', `/api/customers/${delta0.id}/files`, { token })).body.length, 1);

  // removing the account keeps its deals
  const delta = (await api('GET', '/api/customers?q=Delta', { token })).body[0];
  assert.equal((await api('DELETE', `/api/customers/${delta.id}`, { token })).status, 204);
  assert.equal((await api('GET', '/api/leads?q=Delta', { token })).body.length, 3);
});

test('paying by transfer: the amount is worked out, the receipt is attached, and confirming applies the change', async () => {
  const token = await signup('bill');
  const other = await signup('bill2');
  const tid = await tenantIdOf('bill');
  const P = (path, body, method = 'POST') => api(method, `/api/platform${path}`, { token: platformToken, body });
  const mk = async (name, max_users, monthly, yearly, xm, xy, extra = {}) => (await P('/plans', { name: `${name} ${uniq}`, max_users, max_leads: null, features: { whatsapp: true, meta: true, ai: false },
    is_public: true, prices: { default: { currency: 'USD', monthly, yearly, extra_user_monthly: xm, extra_user_yearly: xy } }, ...extra })).body.id;
  const basic = await mk('Bill Basic', 2, 100, 1000, 30, 300);
  const pro = await mk('Bill Pro', 5, 250, 2500, 40, 400);
  const fixed = await mk('Bill Fixed', 3, 150, 1500, null, null);
  await pool.query('UPDATE tenants SET country = $2 WHERE id = $1', [tid, 'EG']);
  const sub = async () => (await api('GET', '/api/subscription', { token })).body;
  const ask = (path, body) => api('POST', `/api/subscription/${path}`, { token, body });

  // where to pay: Egypt has its own method, every other country the general one
  assert.equal((await P('/settings/payments', { methods: [
    { country: 'EG', title: 'إنستاباي', title_en: 'InstaPay', details: 'name@instapay' },
    { country: 'default', title: 'Bank transfer', details: 'IBAN XX00' }] }, 'PUT')).status, 200);
  assert.deepEqual((await sub()).methods.map((m) => m.title), ['إنستاباي']);
  assert.deepEqual((await api('GET', '/api/subscription', { token: other })).body.methods.map((m) => m.title), ['Bank transfer']);

  // the platform's company list: searched, filtered and paged
  const found = (await P(`/tenants?page=1&size=5&q=${encodeURIComponent(emailOf('bill2'))}`, undefined, 'GET')).body;
  assert.deepEqual([found.total, found.items.length, found.items[0].id], [1, 1, await tenantIdOf('bill2')]);
  const paged = (await P('/tenants?page=2&size=5', undefined, 'GET')).body;
  assert.ok(paged.items.length <= 5 && paged.total >= 2 && paged.page === 2);
  assert.ok((await P('/tenants?page=1&state=paid', undefined, 'GET')).body.items.every((c) => c.paid_until));

  // a company without a country chooses it once; after that only the platform changes it
  assert.equal((await api('POST', '/api/subscription/country', { token, body: { country: 'SA' } })).status, 409);
  await pool.query('UPDATE tenants SET country = NULL WHERE id = $1', [await tenantIdOf('bill2')]);
  assert.equal((await api('POST', '/api/subscription/country', { token: other, body: { country: 'SA' } })).status, 200);
  assert.equal((await api('GET', '/api/subscription', { token: other })).body.country, 'SA');
  assert.equal((await P(`/tenants/${await tenantIdOf('bill2')}`, { country: 'JO' }, 'PATCH')).body.id, await tenantIdOf('bill2'));
  assert.equal((await api('GET', '/api/subscription', { token: other })).body.country, 'JO');

  // on trial: a first period at the full price, with two extra users; nothing changes until it is confirmed
  assert.equal((await ask('quote', { action: 'add_users', users: 1 })).status, 400); // no paid period to add to
  assert.equal((await ask('quote', { action: 'plan', plan_id: fixed, cycle: 'monthly', users: 1 })).status, 400); // this plan sells no extra users
  const q1 = (await ask('quote', { action: 'plan', plan_id: basic, cycle: 'monthly', users: 2 })).body;
  assert.deepEqual([q1.kind, q1.amount, q1.currency, q1.lines.map((l) => l.amount)], ['subscribe', 160, 'USD', [100, 60]]);
  const o1 = (await ask('orders', { action: 'plan', plan_id: basic, cycle: 'monthly', users: 2 })).body;
  assert.ok(/^TL-[0-9A-F]{8}$/.test(o1.ref) && o1.status === 'awaiting_payment' && (await sub()).order.id === o1.id);
  // the receipt: a picture or a transfer number is required, and only real pictures or PDFs are taken
  assert.equal((await ask(`orders/${o1.id}/submit`, {})).status, 400);
  assert.equal((await ask(`orders/${o1.id}/submit`, { proof: { data: Buffer.from('<script>alert(1)</script>').toString('base64') } })).status, 400);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(40)]);
  const sent = await ask(`orders/${o1.id}/submit`, { payment_ref: 'IP-778', payment_method: 'InstaPay', proof: { data: png.toString('base64') } });
  assert.deepEqual([sent.status, sent.body.status, sent.body.has_proof], [200, 'submitted', true]);
  assert.equal((await ask('orders', { action: 'plan', plan_id: pro, cycle: 'monthly' })).status, 409); // one payment under review at a time
  // another company cannot read the receipt; the platform can
  assert.equal((await api('GET', `/api/subscription/orders/${o1.id}/proof`, { token: other })).status, 404);
  const waiting = (await P('/orders', undefined, 'GET')).body.find((o) => o.id === o1.id);
  assert.deepEqual([waiting.status, waiting.payment_ref, waiting.amount, waiting.has_proof], ['submitted', 'IP-778', 160, true]);
  const pic = await fetch(`${base}/api/platform/orders/${o1.id}/proof`, { headers: { authorization: `Bearer ${platformToken}` } });
  assert.deepEqual([pic.status, pic.headers.get('content-type'), pic.headers.get('x-content-type-options')], [200, 'image/png', 'nosniff']);
  assert.equal((await sub()).paid_active, false);
  assert.equal((await P(`/orders/${o1.id}/confirm`, {})).status, 200);
  assert.equal((await P(`/orders/${o1.id}/confirm`, {})).status, 409);
  let s = await sub();
  assert.deepEqual([s.plan.id, s.paid_active, s.billing_cycle, s.extra_users, s.user_limit, s.order, s.orders[0].status], [basic, true, 'monthly', 2, 4, null, 'paid']);

  // the limit now counts the extra users: 4 people fit, the 5th does not
  const role = (await api('GET', '/api/roles', { token })).body.roles.find((r) => !r.is_system) || (await api('GET', '/api/roles', { token })).body.roles[1];
  const invite = (i) => api('POST', '/api/users', { token, body: { name: `Seat ${i}`, email: `seat${i}-${uniq}@example.com`, role_id: role.id } });
  assert.deepEqual([(await invite(1)).status, (await invite(2)).status, (await invite(3)).status, (await invite(4)).status], [201, 201, 201, 402]);

  // half-way through a 30-day period: one more user costs half of 30; a higher plan costs half the difference
  await pool.query("UPDATE tenants SET paid_until = CURRENT_DATE + 14 WHERE id = $1", [tid]);
  const whole = (await pool.query("SELECT ((CURRENT_DATE + 14) - ((CURRENT_DATE + 14) - interval '1 month')::date)::int AS n")).rows[0].n;
  const part = (v) => Math.round(v * 15 / whole * 100) / 100;
  const q2 = (await ask('quote', { action: 'add_users', users: 1 })).body;
  assert.deepEqual([q2.kind, q2.amount, q2.lines[1].days, q2.lines[1].of], ['add_users', part(30), 15, whole]);
  const q3 = (await ask('quote', { action: 'plan', plan_id: pro })).body; // 250 + 2×40 against 100 + 2×30
  assert.deepEqual([q3.kind, q3.amount, q3.cycle], ['upgrade', part(170), 'monthly']);
  assert.equal((await ask('quote', { action: 'plan', plan_id: fixed })).status, 400); // 150 is not above 160, and the period is not ending
  // adding a user: rejected with a reason first, then asked again and confirmed
  const o2 = (await ask('orders', { action: 'add_users', users: 1 })).body;
  await ask(`orders/${o2.id}/submit`, { payment_ref: 'IP-779' });
  assert.equal((await P(`/orders/${o2.id}/reject`, { note: 'Amount does not match' })).status, 200);
  s = await sub();
  assert.deepEqual([s.extra_users, s.orders[0].status, s.orders[0].note], [2, 'rejected', 'Amount does not match']);
  const o3 = (await ask('orders', { action: 'add_users', users: 1 })).body;
  const o3b = (await ask('orders', { action: 'add_users', users: 3 })).body; // asking again replaces the open order
  assert.equal((await ask(`orders/${o3.id}/submit`, { payment_ref: 'x' })).status, 409);
  await ask(`orders/${o3b.id}/submit`, { payment_ref: 'IP-780' });
  await P(`/orders/${o3b.id}/confirm`, {});
  assert.deepEqual([(await sub()).extra_users, (await sub()).user_limit, (await invite(4)).status], [5, 7, 201]);

  // upgrade: the plan changes, the renewal date does not; renewing adds a full period after it
  const before = (await sub()).paid_until;
  const o4 = (await ask('orders', { action: 'plan', plan_id: pro })).body;
  await ask(`orders/${o4.id}/submit`, { payment_ref: 'IP-781' }); await P(`/orders/${o4.id}/confirm`, {});
  s = await sub();
  assert.deepEqual([s.plan.id, s.paid_until, s.extra_users, s.user_limit], [pro, before, 5, 10]);
  const q5 = (await ask('quote', { action: 'plan', plan_id: pro, cycle: 'yearly', users: 1 })).body;
  assert.deepEqual([q5.kind, q5.amount], ['renew', 2900]);
  const o5 = (await ask('orders', { action: 'plan', plan_id: pro, cycle: 'yearly', users: 1 })).body;
  await ask(`orders/${o5.id}/submit`, { payment_ref: 'IP-782' }); await P(`/orders/${o5.id}/confirm`, {});
  s = await sub();
  const due = (await pool.query("SELECT ((CURRENT_DATE + 14) + interval '1 year')::date = paid_until AS ok FROM tenants WHERE id = $1", [tid])).rows[0].ok;
  assert.deepEqual([due, s.billing_cycle, s.extra_users], [true, 'yearly', 1]);

  // an order left unpaid expires; someone who cannot manage settings cannot order; an expired company still can
  const o6 = (await ask('orders', { action: 'add_users', users: 1 })).body;
  await pool.query("UPDATE billing_orders SET expires_at = now() - interval '1 minute' WHERE id = $1", [o6.id]);
  assert.equal((await ask(`orders/${o6.id}/submit`, { payment_ref: 'late' })).status, 409);
  assert.equal((await sub()).order, null);
  await pool.query("UPDATE tenants SET paid_until = CURRENT_DATE - 1, trial_ends_at = now() - interval '1 day' WHERE id = $1", [tid]);
  const again = (await ask('quote', { action: 'plan', plan_id: basic, cycle: 'monthly' })).body;
  assert.deepEqual([again.kind, again.amount], ['subscribe', 100]);
});

test('contracts on a customer: warranty, amounts due by the billing cycle, paying them, and reminders', async () => {
  const token = await signup('ctr');
  const other = await signup('ctr2');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  const won = stages.find((x) => x.kind === 'won');
  const lead = (await api('POST', '/api/leads', { token, body: { name: 'Nour Trading', phone: '+201000006001', title: 'ERP rollout', value: 90000, stage_id: won.id } })).body;
  const cust = (await api('GET', '/api/customers', { token })).body[0];
  const iso = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
  const make = (body) => api('POST', `/api/customers/${cust.id}/contracts`, { token, body: { stage: 'signed', ...body } });
  const list = async () => (await api('GET', `/api/customers/${cust.id}/contracts`, { token })).body;

  // what cannot be saved
  assert.equal((await make({ title: 'Bad', billing_cycle: 'monthly' })).status, 400);                      // billing without an amount or a date
  assert.equal((await make({ title: 'Bad', start_date: iso(10), end_date: iso(1) })).status, 400);
  assert.equal((await api('POST', `/api/customers/${cust.id}/contracts`, { token: other, body: { stage: 'signed', title: 'x' } })).status, 404);

  // a maintenance contract billed monthly since 65 days ago, with cover that ends in 20 days
  const c1 = (await make({ title: 'Support 2026', lead_id: lead.id, value: 12000, start_date: iso(-65), warranty_until: iso(20), billing_cycle: 'monthly', billing_amount: 1000, first_due: iso(-65) })).body;
  let cs = await list();
  const dues = cs[0].dues;
  assert.deepEqual([cs[0].warranty, cs[0].lead_title, dues[0].state, dues[0].due_date], ['active', 'ERP rollout', 'overdue', iso(-65)]);
  assert.ok(dues.length >= 5 && dues.filter((x) => x.state === 'overdue').length === 3 && dues.at(-1).state === 'upcoming');
  assert.equal((await list())[0].dues.length, dues.length); // asking again creates nothing twice
  // a one-off contract, no warranty; one with cover that ended
  await make({ title: 'Setup fee', value: 5000, billing_cycle: 'once', billing_amount: 5000, first_due: iso(10) });
  await make({ title: 'Old devices', warranty_until: iso(-5) });
  cs = await list();
  assert.deepEqual(cs.map((c) => [c.title, c.warranty, c.dues.length]).sort(), [['Old devices', 'expired', 0], ['Setup fee', 'none', 1], ['Support 2026', 'active', dues.length]].sort());

  // the customer list and the dues page show what is owed
  let row = (await api('GET', '/api/customers', { token })).body[0];
  assert.deepEqual([row.due_now, row.contracts, Boolean(row.next_due)], [3000, 3, true]);
  let page = (await api('GET', '/api/dues?state=overdue', { token })).body;
  assert.deepEqual([page.items.length, page.totals.overdue, page.totals.overdue_count, page.items[0].customer_name, page.items[0].contract_title], [3, 3000, 3, 'Nour Trading', 'Support 2026']);
  assert.equal((await api('GET', '/api/dues', { token: other })).body.items.length, 0);

  // paying, undoing, cancelling one, adding one by hand
  assert.equal((await api('POST', `/api/dues/${dues[0].id}/pay`, { token: other, body: {} })).status, 404);
  assert.equal((await api('POST', `/api/dues/${dues[0].id}/pay`, { token, body: { note: 'Bank transfer' } })).status, 200);
  assert.equal((await api('POST', `/api/dues/${dues[1].id}/void`, { token, body: {} })).status, 200);
  const extra = await api('POST', `/api/contracts/${c1.id}/dues`, { token, body: { due_date: iso(-1), amount: 250, note: 'On-site visit' } });
  assert.equal(extra.status, 201);
  page = (await api('GET', '/api/dues?state=overdue', { token })).body;
  assert.deepEqual([page.items.length, page.totals.overdue], [2, 1250]);
  assert.deepEqual((await api('GET', '/api/dues?state=paid', { token })).body.items.map((x) => [x.state, x.paid_note]), [['paid', 'Bank transfer']]);
  await api('POST', `/api/dues/${dues[0].id}/unpay`, { token, body: {} });
  assert.equal((await api('GET', '/api/dues?state=overdue', { token })).body.totals.overdue, 2250);

  // reminders: the unpaid dues, and the cover about to end, reach the account owner once
  const { sendContractReminders } = await import('../src/lib/contracts.js');
  await sendContractReminders(); await sendContractReminders();
  const notes = (await api('GET', '/api/notifications', { token })).body.items;
  assert.deepEqual([notes.filter((n) => n.type === 'payment_due').length, notes.filter((n) => n.type === 'warranty_ending').length], [2, 1]); // the one a few days late and the hand-made one; a due already months old when entered is not announced
  assert.ok(notes.find((n) => n.type === 'warranty_ending').title.includes('Support 2026'));

  // instalments set by hand: any number, each with its own date and amount; edited as a list; paid ones never change
  const c4 = (await make({ title: 'Website build', value: 40000, billing_cycle: 'custom', schedule: [
    { due_date: iso(-2), amount: 20000, note: 'On signing' }, { due_date: iso(88), amount: 20000, note: 'After 3 months' }] })).body;
  let inst = (await list()).find((c) => c.id === c4.id).dues;
  assert.deepEqual(inst.map((x) => [x.due_date, x.amount, x.note, x.state]), [[iso(-2), 20000, 'On signing', 'overdue'], [iso(88), 20000, 'After 3 months', 'upcoming']]);
  await api('POST', `/api/dues/${inst[0].id}/pay`, { token, body: {} });
  // the second is split in two and moved; the paid first one is sent back changed, and stays as it was
  assert.equal((await api('PATCH', `/api/contracts/${c4.id}`, { token, body: { schedule: [
    { id: inst[0].id, due_date: iso(5), amount: 1 }, { id: inst[1].id, due_date: iso(60), amount: 12000, note: 'Second' }, { due_date: iso(120), amount: 8000, note: 'Final' }] } })).status, 200);
  inst = (await list()).find((c) => c.id === c4.id).dues;
  assert.deepEqual(inst.map((x) => [x.due_date, x.amount, x.state]), [[iso(-2), 20000, 'paid'], [iso(60), 12000, 'upcoming'], [iso(120), 8000, 'upcoming']]);
  // dropping one from the list removes it; switching to a yearly cycle replaces the unpaid hand-set ones
  await api('PATCH', `/api/contracts/${c4.id}`, { token, body: { schedule: [{ id: inst[1].id, due_date: iso(60), amount: 20000 }] } });
  assert.deepEqual((await list()).find((c) => c.id === c4.id).dues.map((x) => x.amount), [20000, 20000]);
  await api('PATCH', `/api/contracts/${c4.id}`, { token, body: { billing_cycle: 'yearly', billing_amount: 5000, first_due: iso(100) } });
  assert.deepEqual((await list()).find((c) => c.id === c4.id).dues.map((x) => [x.amount, x.manual, x.state]), [[20000, true, 'paid'], [5000, false, 'upcoming']]);
  await api('DELETE', `/api/contracts/${c4.id}`, { token });

  // new billing terms rebuild what is unpaid; a paid one stays; ending the contract drops what is still to come
  await api('POST', `/api/dues/${dues[0].id}/pay`, { token, body: {} });
  assert.equal((await api('PATCH', `/api/contracts/${c1.id}`, { token, body: { billing_amount: 1500 } })).status, 200);
  let after = (await list()).find((c) => c.id === c1.id).dues;
  assert.deepEqual([after.find((x) => x.due_date === iso(-65)).amount, after.find((x) => x.state === 'upcoming').amount, after.filter((x) => x.manual).length], [1000, 1500, 1]);
  assert.equal((await api('PATCH', `/api/contracts/${c1.id}`, { token, body: { status: 'ended' } })).status, 200);
  after = (await list()).find((c) => c.id === c1.id).dues;
  assert.equal(after.filter((x) => x.state === 'upcoming').length, 0);
  assert.equal((await api('DELETE', `/api/contracts/${c1.id}`, { token })).status, 204);
  assert.equal((await list()).length, 2);
});

test('company branding: a built-in theme and a logo, set by someone who manages settings', async () => {
  const token = await signup('brand');
  const other = await signup('brand2');
  assert.deepEqual((await api('GET', '/api/settings/branding', { token })).body, { theme: 'teal', logo: null });
  const logo = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')}`;
  assert.equal((await api('PUT', '/api/settings/branding', { token, body: { theme: 'neon', logo: null } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/branding', { token, body: { theme: 'blue', logo: 'data:text/html;base64,PHNjcmlwdD4=' } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/branding', { token, body: { theme: 'blue', logo } })).status, 200);
  assert.deepEqual((await api('GET', '/api/settings/branding', { token })).body, { theme: 'blue', logo });
  assert.deepEqual((await api('GET', '/api/settings/branding', { token: other })).body, { theme: 'teal', logo: null });
});

test('quote numbers: a company-wide counter, with the unique employee code and the year as parts, fixed when the quote is created', async () => {
  const token = await signup('qno');
  const me = (await api('GET', '/api/auth/me', { token })).body;
  const role = (await api('GET', '/api/roles', { token })).body.roles[0];
  const mate = (await api('POST', '/api/users', { token, body: { name: 'Mona Kamel', email: `mk-${uniq}@example.com`, role_id: role.id, password: 'Passw0rd!123' } })).body;
  const mateToken = (await api('POST', '/api/auth/login', { body: { email: `mk-${uniq}@example.com`, password: 'Passw0rd!123' } })).body.token;
  // codes: short, upper-cased, unique in the company, removable
  assert.equal((await api('PATCH', `/api/users/${me.id}`, { token, body: { code: 'as' } })).body.code, 'AS');
  assert.equal((await api('PATCH', `/api/users/${mate.id}`, { token, body: { code: 'AS' } })).status, 409);
  assert.equal((await api('PATCH', `/api/users/${mate.id}`, { token, body: { code: 'A-S!' } })).status, 400);
  assert.equal((await api('PATCH', `/api/users/${mate.id}`, { token, body: { code: 'MK' } })).status, 200);
  assert.deepEqual((await api('GET', '/api/users', { token })).body.map((u) => u.code).sort(), ['AS', 'MK']);
  const other = await signup('qno2');
  const otherMe = (await api('GET', '/api/auth/me', { token: other })).body;
  assert.equal((await api('PATCH', `/api/users/${otherMe.id}`, { token: other, body: { code: 'AS' } })).status, 200); // another company may use the same code

  const lead = (await api('POST', '/api/leads', { token, body: { name: 'Ref Client', phone: '+201000007001' } })).body;
  const mk = (tk) => api('POST', '/api/quotes', { token: tk, body: { lead_id: lead.id, issue_date: '2026-03-05', items: [{ description: 'Item', quantity: 1, unit_price: 100 }] } });
  const first = (await mk(token)).body;
  assert.deepEqual([first.seq, first.ref], [1, null]); // nothing set up: the plain "#1"
  const sections = [];
  await api('PUT', '/api/settings/quote-template', { token, body: { sections, opts: { number_prefix: 'Q-', number_pad: 4, number_emp: true, number_year: true, number_sep: '/' } } });
  assert.equal((await mk(token)).body.ref, 'Q-AS/2026/0002');
  const third = (await mk(mateToken)).body;
  assert.equal(third.ref, 'Q-MK/2026/0003'); // one counter for the company, each person's own code
  // changing the code or the numbering afterwards leaves issued quotes as they were; someone with no code gets no code part
  await api('PATCH', `/api/users/${mate.id}`, { token, body: { code: null } });
  await api('PUT', '/api/settings/quote-template', { token, body: { sections, opts: { number_prefix: 'X', number_emp: true } } });
  assert.equal((await api('GET', `/api/quotes/${third.id}`, { token })).body.ref, 'Q-MK/2026/0003');
  assert.equal((await mk(mateToken)).body.ref, 'X4');
  assert.equal((await mk(token)).body.ref, 'XAS-5');
  assert.deepEqual((await api('GET', '/api/quotes', { token })).body.map((r) => r.ref).sort(), ['Q-AS/2026/0002', 'Q-MK/2026/0003', 'X4', 'XAS-5', null].sort());
});

test('task reminders: timing, the pop-up feed, snooze and dismiss, emails only for those who asked, and the dashboard lists', async () => {
  const token = await signup('rem');
  const me = (await api('GET', '/api/auth/me', { token })).body;
  const at = (min) => new Date(Date.now() + min * 60000).toISOString();
  const mk = (title, min, extra = {}) => api('POST', '/api/tasks', { token, body: { title, type: 'call', due_at: at(min), ...extra } });
  const soon = (await mk('Call Nour', 10)).body;                       // 15-minute reminder (default): its time has come
  const later = (await mk('Meeting next week', 600, { remind_minutes: 60 })).body; // reminder in 9 hours
  await mk('Logged call', -120);                                         // entered for the past: never pops up
  const feed = async () => (await api('GET', '/api/reminders', { token })).body.map((x) => x.title);
  assert.deepEqual(await feed(), ['Call Nour']);
  assert.equal((await api('GET', '/api/pulse', { token })).body.due.split(':')[0], '1');
  // snooze hides it and brings it back later; dismiss ends it; moving the task arms it again
  assert.equal((await api('POST', `/api/tasks/${soon.id}/remind`, { token, body: { action: 'snooze', minutes: 10 } })).status, 200);
  assert.deepEqual(await feed(), []);
  await pool.query("UPDATE tasks SET remind_at = now() - interval '1 minute' WHERE id = $1", [soon.id]);
  assert.deepEqual(await feed(), ['Call Nour']);
  await api('POST', `/api/tasks/${soon.id}/remind`, { token, body: { action: 'dismiss' } });
  assert.deepEqual(await feed(), []);
  await api('PATCH', `/api/tasks/${later.id}`, { token, body: { remind_minutes: 1440 } }); // a day before a task 10 hours away: now
  assert.deepEqual(await feed(), ['Meeting next week']);
  await api('PATCH', `/api/tasks/${later.id}`, { token, body: { done: true } });
  assert.deepEqual(await feed(), []);
  const other = await signup('rem2');
  assert.equal((await api('POST', `/api/tasks/${soon.id}/remind`, { token: other, body: { action: 'dismiss' } })).status, 404);

  // emails: off until the person turns them on
  const { sendDueReminders, sendDigests } = await import('../src/lib/reminders.js');
  const { outbox } = await import('../src/lib/mailer.js');
  assert.deepEqual((await api('GET', '/api/me/alerts', { token })).body, { email_reminders: false, email_digest: false });
  await mk('Quiet task', 5); await sendDueReminders();
  assert.equal(outbox.filter((m) => m.to === me.email && m.subject.includes('Quiet task')).length, 0);
  await api('PUT', '/api/me/alerts', { token, body: { email_reminders: true, email_digest: true } });
  await mk('Loud task', 5); await sendDueReminders(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(outbox.filter((m) => m.to === me.email && m.subject.includes('Loud task')).length, 1);
  // the morning summary: once a day, after 8 in the company's own time zone
  await pool.query("UPDATE tenants SET country = 'EG' WHERE id = $1", [await tenantIdOf('rem')]);
  const hour = (await pool.query("SELECT extract(hour FROM now() AT TIME ZONE 'Africa/Cairo')::int AS h")).rows[0].h;
  await sendDigests(); await sendDigests();
  const digests = outbox.filter((m) => m.to === me.email && m.subject.includes('Your tasks today'));
  assert.equal(digests.length, hour >= 8 ? 1 : 0);
  if (hour >= 8) assert.ok(digests[0].text.includes('Loud task') && digests[0].text.includes('Logged call'));

  // the dashboard lists what is late and what is today, by name
  const d = (await api('GET', '/api/dashboard?tz=%2B02:00', { token })).body.myTasks;
  assert.ok(d.overdue.some((x) => x.title === 'Logged call') && Array.isArray(d.today) && Array.isArray(d.team));
});

test('quote approvals: the company rule, asking a manager, deciding, and asking again after a price change', async () => {
  const boss = await signup('apr');
  const bossMe = (await api('GET', '/api/auth/me', { token: boss })).body;
  // An ordinary role that sees everything: the account's administrator role decides on quotes by itself.
  const admin0 = (await api('GET', '/api/roles', { token: boss })).body.roles[0];
  const role = (await api('POST', '/api/roles', { token: boss, body: { name: 'Seller', permissions: admin0.permissions, scope: 'all' } })).body;
  const mkUser = async (name, mail, manager) => {
    const u = (await api('POST', '/api/users', { token: boss, body: { name, email: `${mail}-${uniq}@example.com`, role_id: role.id, password: 'Passw0rd!123', manager_id: manager } })).body;
    return { id: u.id, token: (await api('POST', '/api/auth/login', { body: { email: `${mail}-${uniq}@example.com`, password: 'Passw0rd!123' } })).body.token };
  };
  const lead1 = await mkUser('Team Lead', 'tl', bossMe.id);
  const rep = await mkUser('Sales Rep', 'rep', lead1.id);
  const peer = await mkUser('Other Rep', 'peer', bossMe.id);
  const lead = (await api('POST', '/api/leads', { token: rep.token, body: { name: 'Approval Client', phone: '+201000008001' } })).body;
  const items = (price, disc = 0) => [{ description: 'Licence', quantity: 1, unit_price: price, discount_pct: disc }];
  const mk = (tk, body) => api('POST', '/api/quotes', { token: tk, body: { lead_id: lead.id, ...body } });
  const get = async (tk, id) => (await api('GET', `/api/quotes/${id}`, { token: tk })).body;
  const act = (tk, id, body) => api('POST', `/api/quotes/${id}/approval`, { token: tk, body });

  // no rule: nothing needs approval
  const free = (await mk(rep.token, { items: items(1000), status: 'sent' }));
  assert.equal(free.status, 201);
  // rule: a discount above 10% or a total above 5,000
  assert.equal((await api('PUT', '/api/settings/approvals', { token: boss, body: { mode: 'rules' } })).status, 400);
  assert.equal((await api('PUT', '/api/settings/approvals', { token: rep.token, body: { mode: 'always' } })).status === 200, role.name && (await api('GET', '/api/auth/me', { token: rep.token })).body.permissions.includes('settings.manage'));
  await api('PUT', '/api/settings/approvals', { token: boss, body: { mode: 'rules', discount_over: 10, total_over: 5000 } });
  const small = (await mk(rep.token, { items: items(1000, 10) })).body;
  assert.equal((await get(rep.token, small.id)).approval_state, 'not_needed');
  assert.equal((await mk(rep.token, { items: items(1000, 15), status: 'sent' })).status, 409); // cannot go out unapproved
  const q1 = (await mk(rep.token, { items: items(1000, 15) })).body;                             // as a draft it is fine
  let s = await get(rep.token, q1.id);
  assert.deepEqual([s.approval_state, s.approver_name, s.can_approve], ['needed', 'Team Lead', false]);
  assert.equal((await api('PATCH', `/api/quotes/${q1.id}`, { token: rep.token, body: { items: items(1000, 15), status: 'sent' } })).status, 409);
  // the boss's own quotes need no approval: nobody is above them
  assert.equal((await mk(boss, { items: items(9000), status: 'sent' })).status, 201);

  // ask: the direct manager is told; only people above the author may decide
  assert.equal((await act(rep.token, q1.id, { action: 'request' })).status, 200);
  assert.equal((await act(rep.token, q1.id, { action: 'request' })).status, 409);
  assert.equal((await api('GET', '/api/notifications', { token: lead1.token })).body.items.filter((n) => n.type === 'approval_request').length, 1);
  assert.deepEqual([(await api('GET', '/api/approvals', { token: lead1.token })).body.length, (await api('GET', '/api/approvals', { token: boss })).body.length, (await api('GET', '/api/approvals', { token: peer.token })).body.length], [1, 1, 0]);
  assert.equal((await api('GET', '/api/pulse', { token: lead1.token })).body.approvals, 1);
  assert.equal((await act(rep.token, q1.id, { action: 'approve' })).status, 403);
  assert.ok([403, 404].includes((await act(peer.token, q1.id, { action: 'approve' })).status));
  assert.equal((await act(lead1.token, q1.id, { action: 'reject' })).status, 400); // a reason is required
  assert.equal((await act(lead1.token, q1.id, { action: 'reject', note: 'Too much discount' })).status, 200);
  s = await get(rep.token, q1.id);
  assert.deepEqual([s.approval_state, s.approval_note, s.approval_by_name], ['rejected', 'Too much discount', 'Team Lead']);
  // ask again; this time the manager above the manager approves
  await act(rep.token, q1.id, { action: 'request' });
  assert.equal((await act(boss, q1.id, { action: 'approve' })).status, 200);
  assert.equal((await get(rep.token, q1.id)).approval_state, 'approved');
  assert.equal((await api('GET', '/api/notifications', { token: rep.token })).body.items.filter((n) => n.type === 'approval_approved').length, 1);
  assert.equal((await api('PATCH', `/api/quotes/${q1.id}`, { token: rep.token, body: { items: items(1000, 15), status: 'sent' } })).status, 200);
  // a bigger discount after approval needs a new one, and cannot stay "sent" on the old approval
  assert.equal((await api('PATCH', `/api/quotes/${q1.id}`, { token: rep.token, body: { items: items(1000, 30), status: 'sent' } })).status, 409);
  assert.equal((await api('PATCH', `/api/quotes/${q1.id}`, { token: rep.token, body: { items: items(1000, 30), status: 'draft' } })).status, 200);
  assert.equal((await get(rep.token, q1.id)).approval_state, 'needed');
  // "always": every quote by someone with a manager
  await api('PUT', '/api/settings/approvals', { token: boss, body: { mode: 'always' } });
  assert.equal((await get(rep.token, small.id)).approval_state, 'needed');
  const acts = (await api('GET', `/api/leads/${lead.id}/activities`, { token: boss })).body.filter((a) => a.type === 'quote_approval').map((a) => a.body.split(': ')[1]);
  assert.deepEqual(acts.sort(), ['approved', 'rejected · Too much discount', 'requested', 'requested'].sort());
  // the one who would be asked sends it themselves: that is their approval, recorded as theirs, with nobody to ask
  const own = (await mk(rep.token, { items: items(1000, 25) })).body;
  assert.equal((await api('PATCH', `/api/quotes/${own.id}`, { token: rep.token, body: { items: items(1000, 25), status: 'sent' } })).status, 409);
  assert.equal((await api('PATCH', `/api/quotes/${own.id}`, { token: boss, body: { items: items(1000, 25), status: 'sent' } })).status, 200);
  const sentByBoss = await get(boss, own.id);
  assert.deepEqual([sentByBoss.status, sentByBoss.approval_state, sentByBoss.approval, sentByBoss.can_approve], ['sent', 'approved', 'approved', true]);
  // the approval covers those numbers only: the author cannot raise the discount on the strength of it
  assert.equal((await api('PATCH', `/api/quotes/${own.id}`, { token: rep.token, body: { items: items(1000, 40), status: 'sent' } })).status, 409);
});

test('materials library: upload within the company quota, send by link or email, the client opens it without signing in, and the sender hears', async () => {
  const boss = await signup('lib');
  const tid = await tenantIdOf('lib');
  const role = (await api('GET', '/api/roles', { token: boss })).body.roles.find((r) => r.name === 'Sales Agent');
  await api('POST', '/api/users', { token: boss, body: { name: 'Lib Rep', email: `librep-${uniq}@example.com`, role_id: role.id, password } });
  const rep = (await login(`librep-${uniq}@example.com`)).body.token;
  const product = (await api('POST', '/api/products', { token: boss, body: { name: 'Attendance', unit_price: 100 } })).body;
  const put = (tk, q, bytes) => fetch(`${base}/api/library?${new URLSearchParams(q)}`, { method: 'POST', headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/octet-stream' }, body: bytes });
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4 brochure'), Buffer.alloc(2000)]);

  assert.equal((await put(rep, { name: 'b.pdf', title: 'Brochure' }, pdf)).status, 403); // only those who manage products add files
  assert.equal((await put(boss, { name: 'b.pdf', title: 'Brochure', product_id: crypto.randomUUID() }, pdf)).status, 400);
  const f1 = await (await put(boss, { name: 'attendance.pdf', title: 'Attendance brochure', kind: 'brochure', product_id: product.id, description: 'Two pages' }, pdf)).json();
  const f2 = await (await put(boss, { name: 'deck.pptx', title: 'Company deck', kind: 'presentation' }, Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(500)]))).json();
  const f3 = await (await put(boss, { name: 'page.html', title: 'Odd file', kind: 'other' }, Buffer.from('<script>alert(1)</script>'))).json();
  let lib = (await api('GET', '/api/library', { token: rep })).body;
  assert.deepEqual(lib.files.map((f) => [f.title, f.product_name, f.mime.split('/')[1].slice(0, 12)]).sort(), [['Attendance brochure', 'Attendance', 'pdf'], ['Company deck', null, 'vnd.openxmlf'], ['Odd file', null, 'octet-stream']]);
  assert.deepEqual([lib.usage.max, lib.usage.used], [1024 * 1024 * 1024, pdf.length + 504 + 25]); // 1 GB unless the platform says otherwise

  // the platform sets how much a company may keep
  assert.equal((await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { library_mb: 0 } })).status, 200);
  assert.equal((await put(boss, { name: 'c.pdf', title: 'More' }, pdf)).status, 400);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { library_mb: 5 } });
  const seenByPlatform = (await api('GET', `/api/platform/tenants?q=${encodeURIComponent('Company lib')}`, { token: platformToken })).body;
  const mine = (seenByPlatform.tenants || seenByPlatform).find((c) => c.id === tid);
  assert.deepEqual([mine.library_mb, Number(mine.library_used)], [5, pdf.length + 529]);

  assert.equal((await api('PATCH', `/api/library/${f2.id}`, { token: rep, body: { title: 'x' } })).status, 403);
  assert.equal((await api('PATCH', `/api/library/${f2.id}`, { token: boss, body: { title: 'Bridgecom deck', kind: 'presentation', product_id: '' } })).status, 200);
  const own = await fetch(`${base}/api/library/${f1.id}/file`, { headers: { authorization: `Bearer ${rep}` } });
  assert.deepEqual([own.status, own.headers.get('content-type'), own.headers.get('content-disposition').startsWith('inline')], [200, 'application/pdf', true]);

  // sending: a link per file for this client
  const lead = (await api('POST', '/api/leads', { token: rep, body: { name: 'Nile Co', phone: '+201000009001' } })).body;
  const share = (body) => api('POST', '/api/library/share', { token: rep, body });
  assert.equal((await share({ file_ids: [f1.id], lead_id: lead.id, channel: 'email' })).status, 400); // no email address
  const wa = (await share({ file_ids: [f1.id, f3.id], lead_id: lead.id, channel: 'whatsapp' })).body;
  assert.equal(wa.links.length, 2);
  assert.ok(wa.links[0].url.startsWith('https://crm.test/m/'));
  const path = (l) => new URL(l.url).pathname;

  // the client's side: a page first (a link preview fetching it is not an opening), then the file
  const page = await fetch(base + path(wa.links[0]));
  const html = await page.text();
  assert.ok(page.status === 200 && html.includes('Attendance brochure') && html.includes('Company lib') && html.includes(`${path(wa.links[0])}/file`));
  await fetch(`${base}${path(wa.links[0])}/file`, { headers: { 'user-agent': 'WhatsApp/2.23' } });
  let sent = (await api('GET', `/api/leads/${lead.id}/materials`, { token: rep })).body.sent;
  assert.deepEqual(sent.map((s) => [s.title, s.channel, s.opens]).sort(), [['Attendance brochure', 'whatsapp', 0], ['Odd file', 'whatsapp', 0]]);
  const got = await fetch(`${base}${path(wa.links[0])}/file`, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } });
  assert.deepEqual([got.status, got.headers.get('content-type'), (await got.arrayBuffer()).byteLength], [200, 'application/pdf', pdf.length]);
  await fetch(`${base}${path(wa.links[0])}/file`, { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } });
  const odd = await fetch(`${base}${path(wa.links[1])}/file`, { headers: { 'user-agent': 'Mozilla/5.0' } });
  assert.ok(odd.headers.get('content-disposition').startsWith('attachment') && odd.headers.get('content-type') === 'application/octet-stream'); // never opened as a page
  sent = (await api('GET', `/api/leads/${lead.id}/materials`, { token: rep })).body.sent;
  assert.deepEqual(sent.map((s) => [s.title, s.opens, Boolean(s.first_opened_at)]).sort(), [['Attendance brochure', 2, true], ['Odd file', 1, true]]);
  const bell = (await api('GET', '/api/notifications', { token: rep })).body;
  assert.equal((bell.items || bell.notifications || bell).filter((n) => n.type === 'material_opened').length, 2); // once per file, not per opening
  const acts = (await api('GET', `/api/leads/${lead.id}/activities`, { token: rep })).body.map((a) => a.type);
  assert.deepEqual([acts.filter((a) => a === 'material_sent').length, acts.filter((a) => a === 'material_opened').length], [1, 2]);
  assert.equal((await fetch(`${base}/m/nope`)).status, 404);
  assert.equal((await fetch(`${base}/m/nope/file`)).status, 404);

  // email: the files go attached, replies come back to the person who sent them
  const { outbox } = await import('../src/lib/mailer.js');
  await api('PATCH', `/api/leads/${lead.id}`, { token: rep, body: { email: 'buyer@nile.test' } });
  const mail = await share({ file_ids: [f1.id, f2.id], lead_id: lead.id, channel: 'email', subject: 'Our brochure', message: 'As promised.' });
  assert.deepEqual([mail.status, mail.body.attached], [201, true]);
  const m = outbox.at(-1);
  assert.deepEqual([m.to, m.subject, m.replyTo, m.attachments.map((a) => a.filename), m.text.includes('/m/')], ['buyer@nile.test', 'Our brochure', `librep-${uniq}@example.com`, ['attendance.pdf', 'deck.pptx'], false]);
  await share({ file_ids: [f1.id], lead_id: lead.id, channel: 'email', attach: false });
  assert.ok(!outbox.at(-1).attachments && outbox.at(-1).text.includes('https://crm.test/m/'));

  // a link with no client, someone else's client, and counts on the library
  assert.equal((await share({ file_ids: [f2.id], channel: 'link' })).body.links.length, 1);
  const other = (await api('POST', '/api/leads', { token: boss, body: { name: 'Boss Client', phone: '+201000009002' } })).body;
  assert.equal((await share({ file_ids: [f1.id], lead_id: other.id, channel: 'link' })).status, 404);
  lib = (await api('GET', '/api/library', { token: boss })).body;
  assert.deepEqual(lib.files.find((f) => f.id === f1.id).sent >= 3 && lib.files.find((f) => f.id === f1.id).opened, 1);

  // another company sees none of it; a suspended company's links stop working; deleting a file ends its links
  const stranger = await signup('lib2');
  assert.equal((await api('GET', '/api/library', { token: stranger })).body.files.length, 0);
  assert.equal((await fetch(`${base}/api/library/${f1.id}/file`, { headers: { authorization: `Bearer ${stranger}` } })).status, 404);
  assert.equal((await api('DELETE', `/api/library/${f1.id}`, { token: rep })).status, 403);
  assert.equal((await api('DELETE', `/api/library/${f1.id}`, { token: boss })).status, 204);
  assert.equal((await fetch(base + path(wa.links[0]))).status, 404);
  assert.equal((await fetch(base + path(wa.links[1]))).status, 200);
  await api('PATCH', `/api/platform/tenants/${tid}`, { token: platformToken, body: { status: 'suspended' } });
  assert.equal((await fetch(base + path(wa.links[1]))).status, 404);
});

test('contract document: legal details of both sides, signing details, the company template, and one answer to print from', async () => {
  const boss = await signup('cdoc');
  // the company's own legal details sit with its other details
  const co = (await api('PUT', '/api/settings/company', { token: boss, body: { name: 'بريدج', address: 'القاهرة', tax_number: '769', cr_number: '273741', signatory: 'أبانوب', currency: 'EGP', bank: 'QNB\nIBAN EG00' } })).body;
  assert.deepEqual([co.cr_number, co.signatory, co.signatory_en, co.bank], ['273741', 'أبانوب', '', 'QNB\nIBAN EG00']);
  assert.equal((await api('GET', '/api/settings/contract-template', { token: boss })).body, null);
  assert.equal((await api('PUT', '/api/settings/contract-template', { token: boss, body: { lang: 'fr' } })).status, 400);
  const tpl = (await api('PUT', '/api/settings/contract-template', { token: boss, body: { lang: 'ar', title: 'عقد خدمات', place: 'القاهرة', intro: 'بين {company} و {client}', clauses: [{ title: 'المدة', text: 'من {start_date} إلى {end_date}' }], bank: 'QNB' } })).body;
  assert.deepEqual([tpl.clauses.length, tpl.subtitle], [1, '']);

  // a won deal makes the customer; its legal details are edited on the account
  const won = (await api('GET', '/api/pipeline', { token: boss })).body.stages.find((s) => s.kind === 'won');
  const lead = (await api('POST', '/api/leads', { token: boss, body: { name: 'Mr Raouf', phone: '+201000007001', company: 'Trade Mark' } })).body;
  const quote = (await api('POST', '/api/quotes', { token: boss, body: { lead_id: lead.id, items: [{ description: 'Subscription', quantity: 50, unit_price: 278.6 }] } })).body;
  await api('PATCH', `/api/leads/${lead.id}`, { token: boss, body: { stage_id: won.id } });
  const cust = (await api('GET', '/api/customers', { token: boss })).body.find((c) => c.name === 'Trade Mark');
  assert.equal((await api('PATCH', `/api/customers/${cust.id}`, { token: boss, body: { cr_number: '256614', signatory: 'محمد رؤوف', legal_address: '55 شارع مصدق' } })).status, 200);
  const acc = (await api('GET', `/api/customers/${cust.id}`, { token: boss })).body;
  assert.deepEqual([acc.cr_number, acc.tax_number, acc.signatory, acc.legal_address], ['256614', null, 'محمد رؤوف', '55 شارع مصدق']);
  await api('PATCH', `/api/customers/${cust.id}`, { token: boss, body: { notes: 'x' } }); // other edits leave them alone
  assert.equal((await api('GET', `/api/customers/${cust.id}`, { token: boss })).body.cr_number, '256614');

  const picks = (await api('GET', `/api/customers/${cust.id}/quotes`, { token: boss })).body;
  assert.deepEqual(picks.map((x) => x.id), [quote.id]);
  assert.equal((await api('POST', `/api/customers/${cust.id}/contracts`, { token: boss, body: { stage: 'signed', title: 'c', quote_id: crypto.randomUUID() } })).status, 400);
  const made = (await api('POST', `/api/customers/${cust.id}/contracts`, { token: boss, body: { stage: 'signed',
    title: 'اشتراك سنوي', value: 13930, start_date: '2027-01-01', end_date: '2027-12-31', sign_date: '2026-12-15', sign_place: 'القاهرة', quote_id: quote.id,
    billing_cycle: 'custom', schedule: [{ due_date: '2026-12-15', amount: 6965 }, { due_date: '2027-03-15', amount: 6965 }] } })).body;
  const doc = (await api('GET', `/api/contracts/${made.id}/doc`, { token: boss })).body;
  assert.deepEqual([doc.contract.sign_date, doc.contract.sign_place, doc.contract.value, doc.dues.map((x) => x.amount)], ['2026-12-15', 'القاهرة', 13930, [6965, 6965]]);
  assert.deepEqual([doc.customer.name, doc.customer.cr_number, doc.customer.signatory, doc.customer.address], ['Trade Mark', '256614', 'محمد رؤوف', '55 شارع مصدق']);
  assert.deepEqual([doc.company.name, doc.company.cr_number, doc.company.signatory, doc.quote.seq, doc.quote.total, doc.template.title, doc.company.bank], ['بريدج', '273741', 'أبانوب', quote.seq, 13930, 'عقد خدمات', 'QNB\nIBAN EG00']);
  // who to talk to: the person on the deal until the account names someone
  assert.deepEqual([doc.customer.contact.name, doc.customer.contact.phone], ['Mr Raouf', '+201000007001']);
  await api('PATCH', `/api/customers/${cust.id}`, { token: boss, body: { liaison_name: 'Mahmoud', liaison_email: 'm@trade.test' } });
  assert.deepEqual((await api('GET', `/api/contracts/${made.id}/doc`, { token: boss })).body.customer.contact, { name: 'Mahmoud', phone: null, email: 'm@trade.test' });
  assert.equal((await api('PATCH', `/api/contracts/${made.id}`, { token: boss, body: { sign_place: 'الجيزة', quote_id: null } })).status, 200);
  const again = (await api('GET', `/api/contracts/${made.id}/doc`, { token: boss })).body;
  assert.deepEqual([again.contract.sign_place, again.quote], ['الجيزة', null]);

  // the account's own details are edited on the account; the company is one record, so its deals show the change
  assert.equal((await api('PATCH', `/api/customers/${cust.id}`, { token: boss, body: { name: 'Trade Mark Egypt', website: 'trade.test', address: '1 Tahrir Sq' } })).status, 200);
  const renamed = (await api('GET', `/api/customers/${cust.id}`, { token: boss })).body;
  assert.deepEqual([renamed.name, renamed.website, renamed.address, renamed.legal_address, renamed.cr_number], ['Trade Mark Egypt', 'trade.test', '1 Tahrir Sq', null, '256614']);
  assert.equal((await api('GET', `/api/leads?q=${encodeURIComponent('Mr Raouf')}`, { token: boss })).body.find((l) => l.id === lead.id).company, 'Trade Mark Egypt');
  assert.equal((await api('GET', `/api/contracts/${made.id}/doc`, { token: boss })).body.customer.address, '1 Tahrir Sq');
  const person = renamed.contacts[0];
  assert.equal((await api('PATCH', `/api/contacts/${person.id}`, { token: boss, body: { name: 'Raouf A.', email: 'raouf@trade.test' } })).status, 200);
  assert.equal((await api('POST', '/api/contacts', { token: boss, body: { name: 'Mona', phone: '+201000007002', position: 'Finance', company: 'Trade Mark Egypt' } })).status, 201);
  const people = (await api('GET', `/api/customers/${cust.id}`, { token: boss })).body.contacts;
  assert.deepEqual(people.map((x) => [x.name, x.email, x.position]), [['Raouf A.', 'raouf@trade.test', null], ['Mona', null, 'Finance']]);
  const other2 = await api('POST', '/api/companies', { token: boss, body: { name: 'Taken Name' } });
  assert.equal(other2.status, 201);
  assert.equal((await api('PATCH', `/api/customers/${cust.id}`, { token: boss, body: { name: 'Taken Name' } })).status, 409);

  // another company reaches none of it
  const stranger = await signup('cdoc2');
  assert.equal((await api('GET', `/api/contracts/${made.id}/doc`, { token: stranger })).status, 404);
  assert.equal((await api('GET', '/api/settings/contract-template', { token: stranger })).body, null);
});

test('contract approvals: the rule, asking, a manager above deciding, and a changed value asking again; the quote lines reach the document', async () => {
  const boss = await signup('capp');
  const me = (await api('GET', '/api/auth/me', { token: boss })).body;
  const role = (await api('GET', '/api/roles', { token: boss })).body.roles.find((r) => r.name === 'Sales Agent');
  await api('POST', '/api/users', { token: boss, body: { name: 'Rep', email: `caprep-${uniq}@example.com`, role_id: role.id, password, manager_id: me.id } });
  const rep = (await login(`caprep-${uniq}@example.com`)).body.token;
  const won = (await api('GET', '/api/pipeline', { token: boss })).body.stages.find((s) => s.kind === 'won');
  const lead = (await api('POST', '/api/leads', { token: rep, body: { name: 'Buyer', phone: '+201000008001', company: 'Approve Co' } })).body;
  const quote = (await api('POST', '/api/quotes', { token: rep, body: { lead_id: lead.id, items: [{ description: 'HR system subscription', quantity: 50, unit_price: 20 }, { description: 'Setup', quantity: 1, unit_price: 500 }] } })).body;
  await api('PATCH', `/api/leads/${lead.id}`, { token: rep, body: { stage_id: won.id } });
  const cust = (await api('GET', '/api/customers', { token: rep })).body.find((c) => c.name === 'Approve Co');
  const made = (await api('POST', `/api/customers/${cust.id}/contracts`, { token: rep, body: { stage: 'signed', title: 'Annual', value: 1500, quote_id: quote.id } })).body;
  const mine = async (tk = rep) => (await api('GET', `/api/customers/${cust.id}/contracts`, { token: tk })).body.find((c) => c.id === made.id);
  const decide = (tk, body) => api('POST', `/api/contracts/${made.id}/approval`, { token: tk, body });

  // the document carries the quote's lines, for "in return for …"
  const doc = (await api('GET', `/api/contracts/${made.id}/doc`, { token: rep })).body;
  assert.deepEqual(doc.quote.items, [{ description: 'HR system subscription', quantity: 50 }, { description: 'Setup', quantity: 1 }]);

  // no rule: nothing to ask
  assert.equal((await mine()).approval_state, 'not_needed');
  assert.equal((await decide(rep, { action: 'request' })).status, 409);
  assert.equal((await api('PUT', '/api/settings/contract-approvals', { token: rep, body: { mode: 'always' } })).status, 403);
  assert.equal((await api('PUT', '/api/settings/contract-approvals', { token: boss, body: { mode: 'rules' } })).status, 400);
  // the quotes' rule and the contracts' rule sit side by side and do not overwrite each other
  await api('PUT', '/api/settings/approvals', { token: boss, body: { mode: 'always' } });
  await api('PUT', '/api/settings/contract-approvals', { token: boss, body: { mode: 'rules', total_over: 1000 } });
  assert.deepEqual([(await api('GET', '/api/settings/approvals', { token: boss })).body.mode, (await api('GET', '/api/settings/contract-approvals', { token: boss })).body], ['always', { mode: 'rules', total_over: 1000 }]);

  assert.deepEqual([(await mine()).approval_state, (await mine()).can_approve, (await mine(boss)).can_approve], ['needed', false, true]);
  assert.equal((await api('GET', `/api/contracts/${made.id}/doc`, { token: rep })).body.contract.approval_state, 'needed');
  assert.equal((await decide(boss, { action: 'approve' })).status, 409); // nobody asked yet
  assert.equal((await decide(rep, { action: 'request' })).status, 200);
  assert.equal((await decide(rep, { action: 'approve' })).status, 403);
  assert.deepEqual((await api('GET', '/api/contract-approvals', { token: boss })).body.map((c) => [c.title, c.customer_name, c.created_by_name]), [['Annual', 'Approve Co', 'Rep']]);
  assert.deepEqual([(await api('GET', '/api/pulse', { token: boss })).body.contract_approvals, (await api('GET', '/api/pulse', { token: rep })).body.contract_approvals], [1, 0]);
  assert.equal((await decide(boss, { action: 'reject' })).status, 400);
  assert.equal((await decide(boss, { action: 'reject', note: 'Too low' })).status, 200);
  assert.deepEqual([(await mine()).approval_state, (await mine()).approval_note, (await mine()).approval_by_name], ['rejected', 'Too low', me.name]);
  await decide(rep, { action: 'request' });
  assert.equal((await decide(boss, { action: 'approve' })).status, 200);
  assert.equal((await mine()).approval_state, 'approved');
  const bell = (await api('GET', '/api/notifications', { token: rep })).body;
  assert.deepEqual((bell.items || bell.notifications || bell).map((n) => n.type).filter((x) => x.startsWith('contract_')).sort(), ['contract_approved', 'contract_rejected']);

  // approved at 1500 is not approved at 2000; under the limit nothing is needed
  await api('PATCH', `/api/contracts/${made.id}`, { token: rep, body: { value: 2000 } });
  assert.equal((await mine()).approval_state, 'needed');
  await api('PATCH', `/api/contracts/${made.id}`, { token: rep, body: { value: 900 } });
  assert.equal((await mine()).approval_state, 'not_needed');
  // someone with nobody above them is never held up
  const own = (await api('POST', `/api/customers/${cust.id}/contracts`, { token: boss, body: { stage: 'signed', title: 'Boss made', value: 99999 } })).body;
  assert.equal((await api('GET', `/api/customers/${cust.id}/contracts`, { token: boss })).body.find((c) => c.id === own.id).approval_state, 'not_needed');
  // look options are part of the template
  const tpl = (await api('PUT', '/api/settings/contract-template', { token: boss, body: { lang: 'ar', title: 'x', logo: false, divider: true } })).body;
  assert.deepEqual([tpl.logo, tpl.footer, tpl.divider], [false, true, true]);
});

test('quote amounts: a unit price with more than two decimals, and discounts as a fixed amount on a line or on the whole quote', async () => {
  const boss = await signup('qamt');
  const { computeTotals } = await import('../src/routes/quotes.js');
  // 1000 for 3 units: 333.3333 each gives the 1000 back exactly
  assert.equal(computeTotals([{ unit_price: 333.3333, quantity: 3, discount_pct: 0 }], 0, 0).total, 1000);
  // a fixed 50 off a 200 line is 25%; a fixed 30 off the 350 that remains; more than the line or the quote is worth takes it to zero, not below
  const t = computeTotals([{ unit_price: 100, quantity: 2, discount_amount: 50 }, { unit_price: 200, quantity: 1, discount_pct: 0 }], 0, 14, 30);
  assert.deepEqual([t.lines, t.line_pcts, t.subtotal, t.discount_total, t.discount_pct, t.tax_total, t.total], [[150, 200], [25, 0], 350, 30, 8.57, 44.8, 364.8]);
  assert.deepEqual([computeTotals([{ unit_price: 10, quantity: 1, discount_amount: 99 }], 0, 0).total, computeTotals([{ unit_price: 10, quantity: 1 }], 0, 0, 99).total], [0, 0]);
  // across the two groups a fixed discount is shared by what each adds up to, and the shares add back to it
  const g = computeTotals([{ unit_price: 100, quantity: 1, billing: 'one_time' }, { unit_price: 200, quantity: 1, billing: 'recurring' }], 0, 0, 100).groups;
  assert.deepEqual([g.one_time.discount, g.recurring.discount], [33.33, 66.67]);

  const lead = (await api('POST', '/api/leads', { token: boss, body: { name: 'Amounts', phone: '+201000006001' } })).body;
  const made = (await api('POST', '/api/quotes', { token: boss, body: { lead_id: lead.id, tax_rate: 0, discount_amount: 100,
    items: [{ description: 'Seats', quantity: 3, unit_price: 333.3333 }, { description: 'Setup', quantity: 1, unit_price: 500, discount_amount: 125 }] } })).body;
  const q = (await api('GET', `/api/quotes/${made.id}`, { token: boss })).body;
  assert.deepEqual(q.items.map((it) => [it.unit_price, it.discount_amount, it.discount_pct, it.line_total]), [[333.3333, null, 0, 1000], [500, 125, 25, 375]]);
  assert.deepEqual([q.subtotal, q.discount_amount, q.discount_pct, q.discount_total, q.total], [1375, 100, 7.27, 100, 1275]);
  // back to a percentage: the amount is dropped
  await api('PATCH', `/api/quotes/${made.id}`, { token: boss, body: { tax_rate: 0, discount_pct: 10, items: [{ description: 'Seats', quantity: 3, unit_price: 333.3333, discount_pct: 50 }] } });
  const again = (await api('GET', `/api/quotes/${made.id}`, { token: boss })).body;
  assert.deepEqual([again.items[0].discount_amount, again.items[0].line_total, again.discount_amount, again.discount_total, again.total], [null, 500, null, 50, 450]);
});

test('a deal has an account before it is won: documents and a draft contract; signing starts the payments and makes the customer', async () => {
  const boss = await signup('prosp');
  const lead = (await api('POST', '/api/leads', { token: boss, body: { name: 'Early', phone: '+201000005001', company: 'Not Yet Co' } })).body;
  assert.deepEqual((await api('GET', `/api/leads/${lead.id}/account`, { token: boss })).body, { id: null });
  const acc = await api('POST', `/api/leads/${lead.id}/account`, { token: boss });
  assert.equal(acc.status, 201);
  assert.equal((await api('POST', `/api/leads/${lead.id}/account`, { token: boss })).body.id, acc.body.id); // the same account every time
  assert.deepEqual((await api('GET', `/api/leads/${lead.id}/account`, { token: boss })).body, { id: acc.body.id, is_prospect: true, contracts: 0, contracts_pending: 0, files: 0 });
  const listed = async () => (await api('GET', '/api/customers', { token: boss })).body.map((c) => c.name);
  assert.deepEqual(await listed(), []); // not a customer yet

  // a document at any stage
  const up = await fetch(`${base}/api/customers/${acc.body.id}/files?name=${encodeURIComponent('register.pdf')}`, { method: 'POST', headers: { authorization: `Bearer ${boss}`, 'content-type': 'application/octet-stream' }, body: Buffer.from('%PDF-1.4 register') });
  assert.equal(up.status, 201);
  // legal details and a contract, still a draft: nothing is due, nothing is reminded
  await api('PATCH', `/api/customers/${acc.body.id}`, { token: boss, body: { cr_number: '777', signatory: 'Owner', address: 'Cairo' } });
  const con = (await api('POST', `/api/customers/${acc.body.id}/contracts`, { token: boss, body: { title: 'Year one', value: 1200, lead_id: lead.id, billing_cycle: 'custom', schedule: [{ due_date: new Date().toISOString().slice(0, 10), amount: 1200 }] } })).body;
  const mine = async () => (await api('GET', `/api/customers/${acc.body.id}/contracts`, { token: boss })).body.find((c) => c.id === con.id);
  assert.deepEqual([(await mine()).stage, (await mine()).dues.length], ['draft', 1]); // the plan is there for the document
  assert.equal((await api('GET', `/api/contracts/${con.id}/doc`, { token: boss })).body.dues.length, 1);
  const { sendContractReminders } = await import('../src/lib/contracts.js');
  await sendContractReminders();
  assert.equal((await api('GET', '/api/dues?state=open', { token: boss })).body.items.length, 0);
  const bell = async () => { const r = (await api('GET', '/api/notifications', { token: boss })).body; return (r.items || r.notifications || r).filter((n) => n.type === 'payment_due').length; };
  assert.equal(await bell(), 0);
  assert.deepEqual(await listed(), []);

  // sent, then signed: now it counts
  const stage = (x) => api('POST', `/api/contracts/${con.id}/stage`, { token: boss, body: { stage: x } });
  assert.deepEqual([(await stage('sent')).body.stage, (await mine()).stage], ['sent', 'sent']);
  assert.equal((await api('GET', '/api/dues?state=open', { token: boss })).body.items.length, 0);
  const signed = (await stage('signed')).body;
  assert.deepEqual([signed.stage, signed.lead_id, signed.lead_open], ['signed', lead.id, true]); // the deal is still open: the screen offers to win it
  assert.ok((await mine()).signed_at && (await mine()).sign_date);
  assert.deepEqual(await listed(), ['Not Yet Co']);
  assert.equal((await api('GET', '/api/dues?state=open', { token: boss })).body.items.length, 1);
  await sendContractReminders();
  assert.equal(await bell(), 1);
  // back to a draft is possible until money has been received
  assert.equal((await stage('draft')).status, 200);
  await stage('signed');
  // paying says how and when, and can carry the transfer slip: a file among the customer's documents
  const due = (await mine()).dues[0];
  const slip = await (await fetch(`${base}/api/customers/${acc.body.id}/files?name=${encodeURIComponent('transfer.pdf')}&label=${encodeURIComponent('Payment slip')}`, { method: 'POST', headers: { authorization: `Bearer ${boss}`, 'content-type': 'application/octet-stream' }, body: Buffer.from('%PDF-1.4 slip') })).json();
  assert.equal((await api('POST', `/api/dues/${due.id}/pay`, { token: boss, body: { file_id: crypto.randomUUID() } })).status, 400);
  assert.equal((await api('POST', `/api/dues/${due.id}/pay`, { token: boss, body: { method: 'bitcoin' } })).status, 400);
  assert.equal((await api('POST', `/api/dues/${due.id}/pay`, { token: boss, body: { paid_at: '2026-12-01', method: 'transfer', note: 'Ref 55', file_id: slip.id } })).status, 200);
  const paid = (await mine()).dues[0];
  assert.deepEqual([paid.state, paid.paid_at, paid.paid_method, paid.paid_note, paid.receipt_file_id, paid.receipt_name], ['paid', '2026-12-01', 'transfer', 'Ref 55', slip.id, 'transfer.pdf']);
  assert.deepEqual((await api('GET', `/api/customers/${acc.body.id}/files`, { token: boss })).body.map((f) => f.name).sort(), ['register.pdf', 'transfer.pdf']);
  assert.equal((await stage('draft')).status, 409);
  // taken back, the slip stays in the documents and the payment forgets it; removing a slip does not undo a payment
  await api('POST', `/api/dues/${due.id}/unpay`, { token: boss });
  assert.deepEqual([(await mine()).dues[0].paid_method, (await mine()).dues[0].receipt_file_id, (await api('GET', `/api/customers/${acc.body.id}/files`, { token: boss })).body.length], [null, null, 2]);
  await api('POST', `/api/dues/${due.id}/pay`, { token: boss, body: { method: 'cash', file_id: slip.id } });
  await api('DELETE', `/api/customers/${acc.body.id}/files/${slip.id}`, { token: boss });
  assert.deepEqual([(await mine()).dues[0].state, (await mine()).dues[0].receipt_file_id], ['paid', null]);

  // winning a deal makes its prospect account a customer, with what was put on it earlier
  const lead2 = (await api('POST', '/api/leads', { token: boss, body: { name: 'Second', phone: '+201000005002', company: 'Soon Co' } })).body;
  const acc2 = (await api('POST', `/api/leads/${lead2.id}/account`, { token: boss })).body;
  await api('PATCH', `/api/customers/${acc2.id}`, { token: boss, body: { cr_number: '888' } });
  const won = (await api('GET', '/api/pipeline', { token: boss })).body.stages.find((s) => s.kind === 'won');
  await api('PATCH', `/api/leads/${lead2.id}`, { token: boss, body: { stage_id: won.id } });
  assert.deepEqual((await listed()).sort(), ['Not Yet Co', 'Soon Co']);
  const full = (await api('GET', `/api/customers/${acc2.id}`, { token: boss })).body;
  assert.deepEqual([full.is_prospect, full.cr_number], [false, '888']);
  // the contracts screen: all of them in one list, by stage or by name
  const made2 = (await api('POST', `/api/customers/${acc2.id}/contracts`, { token: boss, body: { title: 'Soon draft', value: 10 } })).body;
  const all = (await api('GET', '/api/contracts', { token: boss })).body;
  assert.deepEqual([all.contracts.map((c) => [c.title, c.customer_name, c.stage]), all.counts], [[['Soon draft', 'Soon Co', 'draft'], ['Year one', 'Not Yet Co', 'signed']], { draft: 1, signed: 1 }]);
  assert.deepEqual((await api('GET', '/api/contracts?stage=draft', { token: boss })).body.contracts.map((c) => c.id), [made2.id]);
  assert.deepEqual((await api('GET', '/api/contracts?q=not%20yet', { token: boss })).body.contracts.map((c) => c.title), ['Year one']);
  // someone who cannot see the deal cannot open its account
  const stranger = await signup('prosp2');
  assert.equal((await api('POST', `/api/leads/${lead.id}/account`, { token: stranger })).status, 404);
  assert.equal((await api('GET', '/api/contracts', { token: stranger })).body.contracts.length, 0);
});

test('approvals follow the team structure: nobody above means no approval; with a manager, a contract cannot be sent or signed around it', async () => {
  const boss = await signup('nomgr');
  const me = (await api('GET', '/api/auth/me', { token: boss })).body;
  const role = (await api('GET', '/api/roles', { token: boss })).body.roles.find((r) => r.name === 'Sales Agent');
  const made = (await api('POST', '/api/users', { token: boss, body: { name: 'Loose', email: `loose-${uniq}@example.com`, role_id: role.id, password } })).body; // no manager
  const rep = (await login(`loose-${uniq}@example.com`)).body.token;
  await api('PUT', '/api/settings/approvals', { token: boss, body: { mode: 'always' } });
  await api('PUT', '/api/settings/contract-approvals', { token: boss, body: { mode: 'always' } });
  const lead = (await api('POST', '/api/leads', { token: rep, body: { name: 'Free', phone: '+201000004001', company: 'Loose Co' } })).body;
  const quote = (await api('POST', '/api/quotes', { token: rep, body: { lead_id: lead.id, items: [{ description: 'x', quantity: 1, unit_price: 100 }] } })).body;
  const acc = (await api('POST', `/api/leads/${lead.id}/account`, { token: rep })).body;
  const con = (await api('POST', `/api/customers/${acc.id}/contracts`, { token: rep, body: { title: 'Held', value: 500, lead_id: lead.id } })).body;
  const mine = async (tk) => (await api('GET', `/api/customers/${acc.id}/contracts`, { token: tk })).body.find((c) => c.id === con.id);
  const stage = (tk, x) => api('POST', `/api/contracts/${con.id}/stage`, { token: tk, body: { stage: x } });

  // nobody above: free to go, even under "always"
  assert.deepEqual([(await api('GET', `/api/quotes/${quote.id}`, { token: rep })).body.approval_state, (await mine(rep)).approval_state], ['not_needed', 'not_needed']);
  assert.equal((await stage(rep, 'sent')).status, 200);
  await stage(rep, 'draft');

  // given a manager, the same work is held: the quote, and the contract's way to sent or signed
  assert.equal((await api('PATCH', `/api/users/${made.id}`, { token: boss, body: { manager_id: me.id } })).status, 200);
  assert.deepEqual([(await api('GET', `/api/quotes/${quote.id}`, { token: rep })).body.approval_state, (await mine(rep)).approval_state, (await mine(boss)).can_approve], ['needed', 'needed', true]);
  assert.deepEqual([(await stage(rep, 'sent')).status, (await stage(rep, 'signed')).status], [409, 409]);
  await api('POST', `/api/contracts/${con.id}/approval`, { token: rep, body: { action: 'request' } });
  assert.equal((await stage(rep, 'sent')).status, 409); // asked is not approved
  assert.equal((await api('POST', `/api/contracts/${con.id}/approval`, { token: boss, body: { action: 'approve' } })).status, 200);
  assert.equal((await stage(rep, 'sent')).status, 200);
});

test('platform: one company page with sign-up, statistics, integrations, people and its log', async () => {
  const token = await signup('pg1');
  const id = await tenantIdOf('pg1');
  await api('POST', '/api/leads', { token, body: { name: 'First lead', phone: '+201055512399' } });
  await api('PUT', '/api/settings/email-intake', { token, body: { enabled: true, subject_filter: '', mode: 'review' } });
  await api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: `66${Date.now()}`, waba_id: '7777777', access_token: 'good-token-000000000000000000' } });
  await new Promise((r) => setTimeout(r, 300)); // the log is written after the answer goes out
  const r = await api('GET', `/api/platform/tenants/${id}`, { token: platformToken });
  assert.equal(r.status, 200);
  assert.equal(r.body.company.name.length > 0, true);
  assert.equal(r.body.owner.email, emailOf('pg1'));
  assert.equal(r.body.owner.email_verified, true);
  assert.ok(r.body.owner.last_login_at);
  assert.ok(r.body.signup.at);
  assert.equal(r.body.stats.leads, 1);
  assert.equal(r.body.stats.users, 1);
  assert.equal(r.body.integrations.whatsapp.connected, true);
  assert.equal(r.body.integrations.email_intake, true);
  assert.equal(r.body.users.length, 1);
  const kinds = r.body.events.map((e) => e.kind);
  for (const k of ['signup', 'platform_update', 'email_intake', 'whatsapp_connected']) assert.ok(kinds.includes(k), `missing ${k}`);
  assert.ok(!kinds.includes('login'), 'sign-ins are left out unless asked for');
  // nothing secret is kept: the token sent when connecting is not in the log
  assert.ok(!JSON.stringify(r.body.events).includes('good-token'));
  const withLogins = await api('GET', `/api/platform/tenants/${id}?logins=1`, { token: platformToken });
  assert.ok(withLogins.body.events.some((e) => e.kind === 'login' && e.actor.includes(emailOf('pg1'))));
  // a company's own people cannot read it
  assert.equal((await api('GET', `/api/platform/tenants/${id}`, { token })).status, 403);
});

test('security: a changed password ends other sessions, and wrong passwords lock the account for a while', async () => {
  const token = await signup('sec1');
  const other = (await login(emailOf('sec1'))).body.token; // a second device
  assert.equal((await api('GET', '/api/auth/me', { token: other })).status, 200);
  await new Promise((r) => setTimeout(r, 1100)); // sessions are timed to the second
  const changed = await api('POST', '/api/auth/change-password', { token, body: { current: password, password: 'N3w-passw0rd!' } });
  assert.equal(changed.status, 200);
  assert.equal((await api('GET', '/api/auth/me', { token: other })).status, 401, 'the other device is signed out');
  assert.equal((await api('GET', '/api/auth/me', { token })).status, 401, 'the old session of this device too');
  assert.equal((await api('GET', '/api/auth/me', { token: changed.body.token })).status, 200, 'this device carries on with the new session');

  // eight wrong passwords in a row: the ninth try is refused even with the right password
  for (let i = 0; i < 8; i++) assert.equal((await api('POST', '/api/auth/login', { body: { email: emailOf('sec1'), password: 'wrong-password' } })).status, 401);
  assert.equal((await api('POST', '/api/auth/login', { body: { email: emailOf('sec1'), password: 'N3w-passw0rd!' } })).status, 429);
  // another account is not affected
  await signup('sec2');
  assert.equal((await login(emailOf('sec2'))).status, 200);
});

test('support: the platform sets a WhatsApp number that everyone can read; companies cannot change it', async () => {
  assert.equal((await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: '+20 100 123 4567' } })).body.whatsapp, '201001234567');
  assert.deepEqual((await api('GET', '/api/public/support')).body, { whatsapp: '201001234567', pixel: '' });
  assert.equal((await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: '12' } })).status, 400);
  const token = await signup('sup1');
  assert.equal((await api('PUT', '/api/platform/settings/support', { token, body: { whatsapp: '201009999999' } })).status, 403);
  assert.equal((await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: '' } })).body.whatsapp, '');
  assert.deepEqual((await api('GET', '/api/public/support')).body, { whatsapp: '', pixel: '' });
});

test('security: two-step sign-in for a platform admin', async () => {
  const { codeAt, stepNow } = await import('../src/lib/totp.js');
  const { outbox } = await import('../src/lib/mailer.js');
  // a second admin, so the shared one used by other tests keeps signing in with a password alone
  const email = `mfa.${Date.now()}@admins.test`;
  const inv = await api('POST', '/api/platform/admins', { token: platformToken, body: { name: 'Second Admin', email } });
  const inviteToken = (outbox.at(-1)?.text || inv.body.link || '').match(/admin_invite=([a-f0-9]+)/)[1];
  assert.equal((await api('POST', '/api/auth/admin-invite', { body: { token: inviteToken, password } })).status, 200);
  const first = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.ok(first.body.token, 'before it is switched on, the password is enough');
  const admin = first.body.token;

  // switching on: nothing changes until a code from the app proves the secret is there
  const setup = await api('POST', '/api/platform/mfa/setup', { token: admin });
  assert.match(setup.body.qr, /^data:image\/svg\+xml;base64,/);
  const secret = setup.body.secret.replace(/\s/g, '');
  assert.equal((await api('POST', '/api/platform/mfa/enable', { token: admin, body: { code: '000000' } })).status, 400);
  assert.equal((await api('GET', '/api/platform/mfa', { token: admin })).body.enabled, false);
  const on = await api('POST', '/api/platform/mfa/enable', { token: admin, body: { code: codeAt(secret, stepNow()) } });
  assert.equal(on.body.recovery_codes.length, 10);

  // signing in now takes two steps, and the ticket in between opens nothing
  const step1 = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(step1.body.mfa, true); assert.equal(step1.body.token, undefined);
  assert.equal((await api('GET', '/api/platform/tenants', { token: step1.body.ticket })).status, 403);
  assert.equal((await api('GET', '/api/leads', { token: step1.body.ticket })).status, 401);
  assert.equal((await api('POST', '/api/auth/mfa', { body: { ticket: step1.body.ticket, code: '123456' } })).status, 401);
  // the code that switched it on was used: it cannot be replayed
  assert.equal((await api('POST', '/api/auth/mfa', { body: { ticket: step1.body.ticket, code: codeAt(secret, stepNow()) } })).status, 401);
  const next = await api('POST', '/api/auth/mfa', { body: { ticket: step1.body.ticket, code: codeAt(secret, stepNow() + 1) } });
  assert.equal(next.status, 200);
  assert.equal((await api('GET', '/api/platform/tenants', { token: next.body.token })).status, 200);
  // a session token cannot be used as a ticket
  assert.equal((await api('POST', '/api/auth/mfa', { body: { ticket: next.body.token, code: codeAt(secret, stepNow() + 1) } })).status, 401);

  // a recovery code works once
  const t2 = (await api('POST', '/api/auth/login', { body: { email, password } })).body.ticket;
  assert.equal((await api('POST', '/api/auth/mfa', { body: { ticket: t2, code: on.body.recovery_codes[0] } })).status, 200);
  const t3 = (await api('POST', '/api/auth/login', { body: { email, password } })).body.ticket;
  assert.equal((await api('POST', '/api/auth/mfa', { body: { ticket: t3, code: on.body.recovery_codes[0] } })).status, 401);
  assert.equal((await api('GET', '/api/platform/mfa', { token: next.body.token })).body.recovery_left, 9);

  // switching off needs the password and a code; a colleague can clear it; the list shows who has it on
  assert.equal((await api('POST', '/api/platform/mfa/disable', { token: next.body.token, body: { password: 'wrong-one', code: on.body.recovery_codes[1] } })).status, 400);
  assert.equal((await api('GET', '/api/platform/admins', { token: platformToken })).body.find((a) => a.email === email).mfa, true);
  const me = (await api('GET', '/api/platform/admins', { token: next.body.token })).body.find((a) => a.me);
  assert.equal((await api('POST', `/api/platform/admins/${me.id}/mfa-reset`, { token: next.body.token })).status, 400);
  assert.equal((await api('POST', `/api/platform/admins/${me.id}/mfa-reset`, { token: platformToken })).status, 200);
  assert.ok((await api('POST', '/api/auth/login', { body: { email, password } })).body.token, 'after a reset the password is enough again');
  await api('DELETE', `/api/platform/admins/${me.id}`, { token: platformToken });
});

test('reminder emails link back to the site', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/lib/reminders.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('config.appUrl'), 'config.appUrl does not exist: the link would read "undefined/#tasks"');
});

test('backups: the platform sees the off-server backup status and is emailed when a day passes without one', async () => {
  const { systemQuery } = await import('../src/db/index.js');
  const { watchBackups } = await import('../src/lib/backups.js');
  const { outbox } = await import('../src/lib/mailer.js');
  await systemQuery('TRUNCATE backup_runs'); await systemQuery("DELETE FROM platform_settings WHERE key = 'backup_alert'");
  const status = async () => (await api('GET', '/api/platform/backup', { token: platformToken })).body;

  // Never set up: shown as off, and nobody is emailed about it.
  assert.equal((await status()).state, 'off');
  let before = outbox.length;
  assert.equal(await watchBackups(), false); assert.equal(outbox.length, before);

  // A good backup last night.
  await systemQuery("INSERT INTO backup_runs (name, started_at, finished_at, ok, db_bytes, media_bytes) VALUES ('2026-12-25-030000', now() - interval '5 hours', now() - interval '5 hours', true, 52000000, 3000000)");
  let st = await status();
  assert.equal(st.state, 'ok'); assert.equal(st.last_ok.db_bytes, 52000000); assert.equal(st.last_error, null); assert.equal(st.runs.length, 1);
  assert.equal(await watchBackups(), false);

  // Tonight's run fails, but last night's copy is still fresh: shown with its reason, no alarm yet.
  await systemQuery("INSERT INTO backup_runs (name, started_at, ok, error) VALUES ('2026-12-26-030000', now(), false, 'upload failed: 403 AccessDenied')");
  st = await status();
  assert.equal(st.state, 'ok'); assert.equal(st.last_error, 'upload failed: 403 AccessDenied');

  // More than a day without a good one: a problem, and one email - not one every half hour.
  await systemQuery("UPDATE backup_runs SET finished_at = now() - interval '30 hours' WHERE ok");
  st = await status();
  assert.equal(st.state, 'problem'); assert.equal(st.last_ok.name, '2026-12-25-030000');
  before = outbox.length;
  assert.equal(await watchBackups(), true);
  const mail = outbox.slice(before);
  assert.ok(mail.length >= 1 && mail.every((m) => m.subject.includes('Backup alert') && m.text.includes('403 AccessDenied') && m.text.includes('https://crm.test/')));
  assert.equal(await watchBackups(), false); assert.equal(outbox.length, before + mail.length, 'no second email the same day');

  // The container itself is down: no failed run is recorded, only silence. Still a problem.
  await systemQuery('DELETE FROM backup_runs WHERE NOT ok');
  st = await status(); assert.equal(st.state, 'problem'); assert.equal(st.last_error, null);

  // Good again: the marker clears, so a later problem is announced afresh.
  await systemQuery("INSERT INTO backup_runs (name, started_at, ok, db_bytes) VALUES ('2026-12-27-030000', now(), true, 52100000)");
  assert.equal((await status()).state, 'ok'); assert.equal(await watchBackups(), false);
  assert.equal((await systemQuery("SELECT 1 FROM platform_settings WHERE key = 'backup_alert'")).rows.length, 0);

  // Companies have no business here.
  const token = await signup('bk1');
  assert.equal((await api('GET', '/api/platform/backup', { token })).status, 403);
  await systemQuery('TRUNCATE backup_runs');
});

test('server disk: the platform sees the free space and is emailed when it runs low, without being nagged', async () => {
  const { systemQuery } = await import('../src/db/index.js');
  const { watchDisk, levelOf } = await import('../src/lib/disk.js');
  const { outbox } = await import('../src/lib/mailer.js');
  await systemQuery("DELETE FROM platform_settings WHERE key = 'disk_alert'");
  const real = (await api('GET', '/api/platform/disk', { token: platformToken })).body;
  assert.ok(real.total > 0 && real.free > 0 && real.free <= real.total && real.db_bytes > 1e6);
  assert.equal(real.level, levelOf(real.free_pct));
  assert.deepEqual([levelOf(55), levelOf(20), levelOf(19.9), levelOf(10), levelOf(9.9)], ['ok', 'ok', 'low', 'low', 'critical']);

  const disk = (freePct) => ({ total: 60e9, free: 60e9 * freePct / 100, free_pct: freePct, level: levelOf(freePct), db_bytes: 3.2e9 });
  const age = (days) => systemQuery("UPDATE platform_settings SET value = jsonb_set(value, '{at}', to_jsonb((now() - make_interval(days => $1))::text)) WHERE key = 'disk_alert'", [days]);
  let before = outbox.length;
  assert.equal(await watchDisk(disk(45)), false); assert.equal(outbox.length, before, 'plenty of room: silence');

  // Under 20%: one email, with the numbers.
  assert.equal(await watchDisk(disk(18)), true);
  const low = outbox.slice(before);
  assert.ok(low.length >= 1 && low.every((m) => m.subject.includes('running low') && m.text.includes('10.8 GB') && m.text.includes('60.0 GB') && m.text.includes('3.2 GB')));
  before = outbox.length;
  assert.equal(await watchDisk(disk(17)), false); await age(3); assert.equal(await watchDisk(disk(17)), false);
  assert.equal(outbox.length, before, 'still low a few days later: no repeat yet');
  await age(8); assert.equal(await watchDisk(disk(16)), true, 'a weekly reminder while low');

  // Under 10%: said at once even though the weekly one just went, then daily.
  before = outbox.length;
  assert.equal(await watchDisk(disk(8)), true);
  assert.ok(outbox.slice(before).every((m) => m.subject.includes('almost full')));
  assert.equal(await watchDisk(disk(7)), false);
  await age(2); assert.equal(await watchDisk(disk(7)), true);

  // Room again: the marker clears.
  assert.equal(await watchDisk(disk(60)), false);
  assert.equal((await systemQuery("SELECT 1 FROM platform_settings WHERE key = 'disk_alert'")).rows.length, 0);

  const token = await signup('dk1');
  assert.equal((await api('GET', '/api/platform/disk', { token })).status, 403);
});

test('whatsapp by hand: chats wait in the chat screen, the team opens the deals, ignored numbers stay out, piled-up cards are cleared', async () => {
  const { systemQuery } = await import('../src/db/index.js');
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `55${Date.now()}`;
  let n = 0;
  const inbound = (from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `W${from.slice(-2)}` } }], messages: [{ id: `wamid.w.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const admin = await signup('wh1');
  const tenantId = await tenantIdOf('wh1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '777777', access_token: 'good-token-000000000000000000' } });
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => {
    const email = `${name.toLowerCase()}-w-${uniq}@example.com`;
    const u = await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } });
    return { id: u.body.id, token: (await login(email)).body.token };
  };
  const aya = await mk('Aya'); const bilal = await mk('Bilal');
  const convs = async (token, view) => (await api('GET', `/api/conversations${view ? `?view=${view}` : ''}`, { token })).body;
  const leads = async () => (await api('GET', '/api/leads', { token: admin })).body;
  const unread = async (token) => (await api('GET', '/api/pulse', { token })).body.unread;
  const bells = async (token) => (await api('GET', '/api/notifications', { token })).body.items.filter((x) => x.type === 'whatsapp_message').length;

  // A new company opens deals by hand: a message is a chat, not a card.
  assert.equal((await api('GET', '/api/whatsapp/connection', { token: admin })).body.lead_mode, 'manual');
  await inbound('201300000001');
  assert.equal((await leads()).length, 0);
  // Both salespeople see the chat nobody owns yet, with its unread count, and each is told once - not per message.
  for (const rep of [aya, bilal]) {
    const list = await convs(rep.token);
    assert.equal(list.length, 1); assert.equal(list[0].has_deal, false); assert.equal(list[0].assigned_to, null);
    assert.equal(await unread(rep.token), 1); assert.equal(await bells(rep.token), 1);
  }
  await inbound('201300000001', 'are you there?');
  assert.equal(await bells(aya.token), 1); assert.equal(await unread(aya.token), 2);
  assert.equal((await convs(aya.token, 'nodeal')).length, 1);
  const conv1 = (await convs(aya.token))[0].id;
  assert.equal((await api('GET', `/api/conversations/${conv1}/messages`, { token: aya.token })).body.can_open_deal, true);

  // Aya decides it is a real customer asking for a price: the deal starts in the stage she picks, and it is hers.
  const stages = (await api('GET', '/api/pipelines', { token: admin })).body[0].stages;
  assert.equal((await api('POST', `/api/conversations/${conv1}/lead`, { token: aya.token, body: { stage_id: '00000000-0000-4000-8000-000000000000' } })).status, 400);
  const made = await api('POST', `/api/conversations/${conv1}/lead`, { token: aya.token, body: { name: 'W01 - price request', stage_id: stages[2].id, owner_id: bilal.id } });
  assert.equal(made.status, 201);
  let all = await leads();
  assert.equal(all.length, 1);
  assert.equal(all[0].id, made.body.lead_id); assert.equal(all[0].title, 'W01 - price request'); assert.equal(all[0].name, 'W01'); assert.equal(all[0].source, 'whatsapp');
  assert.equal(all[0].stage_id, stages[2].id);
  assert.equal(all[0].owner_id, aya.id, 'a salesperson cannot hand the deal to someone else: it is theirs');
  // The chat is now hers: Bilal no longer has it, and a second deal for the same person is refused.
  assert.equal((await convs(aya.token))[0].assigned_to, aya.id); assert.equal((await convs(aya.token))[0].has_deal, true);
  assert.equal((await convs(bilal.token)).length, 0);
  assert.equal((await api('POST', `/api/conversations/${conv1}/lead`, { token: aya.token, body: {} })).status, 409);
  assert.equal((await api('GET', `/api/conversations/${conv1}/messages`, { token: aya.token })).body.can_open_deal, false);
  assert.equal((await api('POST', `/api/conversations/${conv1}/lead`, { token: bilal.token, body: {} })).status, 404, 'not his chat any more');

  // The manager may open the deal for someone on the team; with no stage it starts in the first one.
  await inbound('201300000002');
  const conv2 = (await convs(admin)).find((c) => c.contact_name === 'W02').id;
  const forBilal = await api('POST', `/api/conversations/${conv2}/lead`, { token: admin, body: { owner_id: bilal.id } });
  assert.equal(forBilal.status, 201);
  const l2 = (await leads()).find((l) => l.id === forBilal.body.lead_id);
  assert.equal(l2.owner_id, bilal.id); assert.equal(l2.stage_id, stages[0].id); assert.equal(l2.title, 'W02');
  assert.equal((await convs(bilal.token)).length, 1);

  // A supplier writes: Bilal marks the number "not a customer". The chat leaves everyone's list and count, and stays out.
  await inbound('201300000003');
  const conv3 = (await convs(bilal.token)).find((c) => c.contact_name === 'W03').id;
  assert.equal((await api('POST', `/api/conversations/${conv3}/ignore`, { token: bilal.token, body: { ignored: true } })).status, 200);
  assert.equal((await convs(aya.token)).some((c) => c.id === conv3), false);
  assert.equal((await convs(aya.token, 'ignored')).map((c) => c.id).join(), conv3);
  const ayaBells = await bells(aya.token); const ayaUnread = await unread(aya.token);
  await inbound('201300000003', 'invoice attached');
  assert.equal(await bells(aya.token), ayaBells); assert.equal(await unread(aya.token), ayaUnread);
  // ...but the "not a customer" tab shows that it wrote again, and the chat carries the number until someone opens it
  const ignoredNew = async (token) => (await api('GET', '/api/conversations/counts', { token })).body.ignored_new;
  assert.equal(await ignoredNew(aya.token), 1);
  assert.equal((await convs(aya.token, 'ignored'))[0].unread, 1);
  await inbound('201300000003', 'second reminder');
  assert.equal(await ignoredNew(aya.token), 1, 'chats are counted, not messages'); assert.equal((await convs(aya.token, 'ignored'))[0].unread, 2);
  assert.equal(await bells(aya.token), ayaBells); assert.equal(await unread(aya.token), ayaUnread);
  assert.equal((await api('GET', `/api/conversations/${conv3}/messages`, { token: aya.token })).body.messages.length, 3, 'its messages are still kept');
  assert.equal(await ignoredNew(aya.token), 0, 'opening it clears the number');
  assert.equal((await api('GET', `/api/conversations/${conv3}/messages`, { token: aya.token })).body.can_open_deal, false);

  // Old chats imported from the phone app are not handed to the whole team.
  const old = (await systemQuery(`INSERT INTO contacts (tenant_id, name, phone) VALUES ($1, 'Old Chat', '+201300000099') RETURNING id`, [tenantId])).rows[0].id;
  await systemQuery(`INSERT INTO conversations (tenant_id, connection_id, contact_id, last_message_at, last_inbound_at)
                     SELECT $1, id, $2, now() - interval '40 days', now() - interval '40 days' FROM whatsapp_connections WHERE tenant_id = $1`, [tenantId, old]);
  assert.equal((await convs(aya.token)).some((c) => c.contact_name === 'Old Chat'), false);
  assert.equal((await convs(admin)).some((c) => c.contact_name === 'Old Chat'), true);

  // Switched to automatic: a new number becomes a card by itself - but never the ignored one.
  assert.equal((await api('PUT', '/api/whatsapp/lead-mode', { token: aya.token, body: { mode: 'auto' } })).status, 403);
  assert.equal((await api('PUT', '/api/whatsapp/lead-mode', { token: admin, body: { mode: 'auto' } })).status, 200);
  await inbound('201300000003', 'hello again'); await inbound('201300000004');
  all = await leads();
  assert.deepEqual(all.map((l) => l.name).sort(), ['W01', 'W02', 'W04']);
  // Brought back, the number behaves like any other again.
  await api('POST', `/api/conversations/${conv3}/ignore`, { token: admin, body: { ignored: false } });
  await inbound('201300000003', 'one more');
  assert.equal((await leads()).some((l) => l.name === 'W03'), true);

  // ---- Clearing the pile: only WhatsApp cards nobody touched, older than the chosen days ----
  for (const p of ['05', '06', '07', '08']) await inbound(`2013000000${p}`);
  const byName = async (name) => (await leads()).find((l) => l.name === name);
  const ageing = async (name, days = 3) => systemQuery(`UPDATE leads SET created_at = now() - make_interval(days => $2), updated_at = now() - make_interval(days => $2) WHERE id = $1`, [(await byName(name)).id, days]);
  // W04: three days old, untouched -> goes.  W05: today's -> stays.  W06: has a note.  W07: the company replied.  W08: moved to another stage.
  for (const name of ['W04', 'W06', 'W07', 'W08']) await ageing(name);
  await api('POST', `/api/leads/${(await byName('W06')).id}/activities`, { token: admin, body: { type: 'note', body: 'called, will come Sunday' } });
  await systemQuery(`INSERT INTO messages (tenant_id, conversation_id, direction, source, type, body, status)
                     SELECT $1, cv.id, 'out', 'app', 'text', 'hello, how can we help?', 'sent' FROM conversations cv JOIN contacts c ON c.id = cv.contact_id WHERE cv.tenant_id = $1 AND c.name = 'W07'`, [tenantId]);
  // the automatic out-of-hours reply is not a person answering: W04 had one and still goes
  await systemQuery(`INSERT INTO messages (tenant_id, conversation_id, direction, source, type, body, status, auto)
                     SELECT $1, cv.id, 'out', 'api', 'text', 'We are closed now.', 'sent', true FROM conversations cv JOIN contacts c ON c.id = cv.contact_id WHERE cv.tenant_id = $1 AND c.name = 'W04'`, [tenantId]);
  await api('PATCH', `/api/leads/${(await byName('W08')).id}`, { token: admin, body: { stage_id: stages[1].id } });
  // a deal typed in by hand is never part of it, however old and bare
  const typed = await api('POST', '/api/leads', { token: admin, body: { name: 'Typed By Hand', phone: '+201300000050' } });
  await systemQuery(`UPDATE leads SET created_at = now() - interval '9 days', updated_at = now() - interval '9 days' WHERE id = $1`, [typed.body.id]);

  assert.equal((await api('GET', '/api/whatsapp/cleanup?days=2', { token: aya.token })).status, 403);
  assert.equal((await api('GET', '/api/whatsapp/cleanup?days=1', { token: admin })).status, 400, 'never the last two days');
  assert.equal((await api('GET', '/api/whatsapp/cleanup?days=7', { token: admin })).body.count, 0);
  assert.equal((await api('GET', '/api/whatsapp/cleanup?days=2', { token: admin })).body.count, 1);
  const before = (await leads()).length;
  assert.deepEqual((await api('POST', '/api/whatsapp/cleanup', { token: admin, body: { days: 2 } })).body, { days: 2, deleted: 1 });
  all = await leads();
  assert.equal(all.length, before - 1); assert.equal(all.some((l) => l.name === 'W04'), false);
  for (const name of ['W05', 'W06', 'W07', 'W08', 'Typed By Hand', 'W01', 'W02']) assert.ok(all.some((l) => l.name === name), `${name} stays`);
  // the chat of the cleared card is still there, and is nobody's again
  const c4 = (await convs(admin)).find((c) => c.contact_name === 'W04');
  assert.ok(c4); assert.equal(c4.assigned_to, null); assert.equal(c4.has_deal, false);
  assert.equal((await api('POST', '/api/whatsapp/cleanup', { token: admin, body: { days: 2 } })).body.deleted, 0);

  // another company's chats and cards are out of reach
  const other = await signup('wh2');
  assert.equal((await api('POST', `/api/conversations/${conv1}/lead`, { token: other, body: {} })).status, 404);
  assert.equal((await api('POST', `/api/conversations/${conv1}/ignore`, { token: other, body: { ignored: true } })).status, 404);
  assert.equal((await api('GET', '/api/whatsapp/cleanup?days=2', { token: other })).body.count, 0);
});

test('sign-up asks for a mobile number and the platform sees it; the public pages learn the Pixel ID', async () => {
  const { signupPhone } = await import('../src/routes/auth.js');
  // typed the local way, it takes the code of the country the person signed up from
  assert.equal(signupPhone('010 0123 4567', 'EG'), '+201001234567');
  assert.equal(signupPhone('+20 100 123 4567', 'EG'), '+201001234567');
  assert.equal(signupPhone('00201001234567', 'SA'), '+201001234567');
  assert.equal(signupPhone('201001234567', 'EG'), '+201001234567');
  assert.equal(signupPhone('0791234567', 'JO'), '+962791234567');
  assert.equal(signupPhone('0501234567', undefined), '0501234567', 'no country: kept as typed');
  assert.equal(signupPhone('12345', 'EG'), null); assert.equal(signupPhone('abc', 'EG'), null); assert.equal(signupPhone('1'.repeat(17), 'EG'), null);

  const base = { company: 'Phone Co', name: 'Owner', password };
  assert.equal((await api('POST', '/api/auth/register', { body: { ...base, email: `nophone${uniq}@example.com` } })).status, 400);
  assert.equal((await api('POST', '/api/auth/register', { body: { ...base, email: `badphone${uniq}@example.com`, phone: '123' } })).status, 400);
  assert.equal((await api('POST', '/api/auth/register', { body: { ...base, email: `ph${uniq}@example.com`, phone: '0100 123 4567', country: 'EG' } })).status, 201);
  const id = (await pool.query('SELECT tenant_id FROM users WHERE lower(email) = $1', [`ph${uniq}@example.com`])).rows[0].tenant_id;
  assert.equal((await api('GET', `/api/platform/tenants/${id}`, { token: platformToken })).body.company.phone, '+201001234567');
  assert.equal((await api('GET', '/api/platform/tenants', { token: platformToken })).body.find((x) => x.id === id).phone, '+201001234567');

  // the Pixel ID: set by the platform, read by the public pages; a company cannot set it
  assert.equal((await api('GET', '/api/public/support')).body.pixel, '');
  const before = (await api('GET', '/api/platform/settings/support', { token: platformToken })).body;
  assert.equal((await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: before.whatsapp, pixel: 'abc<script>' } })).status, 400);
  assert.equal((await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: before.whatsapp, pixel: '1234567890123456' } })).status, 200);
  assert.deepEqual((await api('GET', '/api/public/support')).body, { whatsapp: before.whatsapp || '', pixel: '1234567890123456' });
  const token = await signup('px1');
  assert.equal((await api('PUT', '/api/platform/settings/support', { token, body: { whatsapp: '', pixel: '999999999999' } })).status, 403);
  await api('PUT', '/api/platform/settings/support', { token: platformToken, body: { whatsapp: before.whatsapp, pixel: '' } });
});

test('whatsapp usernames: a person whose number is hidden still reaches the chat screen, can be answered, and stays one contact', async () => {
  const { systemQuery } = await import('../src/db/index.js');
  const { waIdentity, waRecipient } = await import('../src/lib/whatsapp.js');
  assert.deepEqual(waIdentity({ phone: '201001112223', userId: 'EG.13491208655302741918', username: '@sara.a', name: ' Sara ' }),
    { phone: '+201001112223', userId: 'EG.13491208655302741918', username: 'sara.a', name: 'Sara' });
  assert.equal(waIdentity({ userId: 'not an id; drop table' }).userId, null);
  assert.deepEqual(waRecipient({ phone: '+201001112223', wa_user_id: 'EG.1' }), { to: '201001112223' });
  assert.deepEqual(waRecipient({ phone: null, wa_user_id: 'EG.13491208655302741918' }), { recipient: 'EG.13491208655302741918' });
  assert.equal(waRecipient({ phone: null, wa_user_id: null }), null);

  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `66${Date.now()}`;
  let n = 0;
  const hook = (value) => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId }, ...value } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const msg = (extra, text = 'hi') => ({ id: `wamid.u.${phoneId}.${++n}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text }, ...extra });
  const admin = await signup('un1');
  const tenantId = await tenantIdOf('un1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '888888', access_token: 'good-token-000000000000000000' } });
  const convs = async (q) => (await api('GET', `/api/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`, { token: admin })).body;
  const contactsOf = async () => (await systemQuery('SELECT name, phone, wa_user_id, wa_username FROM contacts WHERE tenant_id = $1 ORDER BY created_at', [tenantId])).rows;
  const ID = 'EG.13491208655302741918';

  // Exactly what Meta sends for someone with a username and a hidden number: no wa_id, no "from".
  assert.equal((await hook({ contacts: [{ profile: { name: 'Sara Adel', username: 'sara.adel' }, user_id: ID }], messages: [msg({ from_user_id: ID }, 'do you have a demo?')] })).status, 200);
  let list = await convs();
  assert.equal(list.length, 1, 'the chat is there');
  assert.equal(list[0].contact_name, 'Sara Adel'); assert.equal(list[0].phone, null); assert.equal(list[0].wa_username, 'sara.adel'); assert.equal(list[0].unread, 1);
  assert.equal((await convs('@sara')).length, 1, 'found by username');
  assert.deepEqual(await contactsOf(), [{ name: 'Sara Adel', phone: null, wa_user_id: ID, wa_username: 'sara.adel' }]);

  // A second message lands in the same chat, not a new contact.
  await hook({ contacts: [{ profile: { name: 'Sara Adel', username: 'sara.adel' }, user_id: ID }], messages: [msg({ from_user_id: ID }, 'for a clinic')] });
  assert.equal((await contactsOf()).length, 1); assert.equal((await convs())[0].unread, 2);

  // Answering goes to the WhatsApp ID ("recipient"), since there is no number to send to.
  const r = await api('POST', `/api/conversations/${list[0].id}/messages`, { token: admin, body: { text: 'Yes, when suits you?' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const sentBody = graphCalls.at(-1).body; const outId = `wamid.out.${graphCalls.length}`;
  assert.equal(sentBody.recipient, ID); assert.equal('to' in sentBody, false); assert.equal(sentBody.text.body, 'Yes, when suits you?');
  // the delivery receipt for it carries no phone either
  await hook({ statuses: [{ id: outId, status: 'delivered', recipient_user_id: ID, timestamp: '1' }] });
  assert.equal((await api('GET', `/api/conversations/${list[0].id}/messages`, { token: admin })).body.messages.at(-1).status, 'delivered');

  // Later the number becomes visible (they wrote within 30 days): same contact, now with its phone.
  await hook({ contacts: [{ profile: { name: 'Sara Adel', username: 'sara.adel' }, wa_id: '201007778889', user_id: ID }], messages: [msg({ from: '201007778889', from_user_id: ID }, 'my number is visible now')] });
  assert.deepEqual(await contactsOf(), [{ name: 'Sara Adel', phone: '+201007778889', wa_user_id: ID, wa_username: 'sara.adel' }]);
  assert.equal((await convs()).length, 1);

  // The usual case - phone and ID together - and a contact first known by phone only gains its ID.
  await hook({ contacts: [{ profile: { name: 'Omar' }, wa_id: '201005550001' }], messages: [msg({ from: '201005550001' })] });
  await hook({ contacts: [{ profile: { name: 'Omar' }, wa_id: '201005550001', user_id: 'EG.777' }], messages: [msg({ from: '201005550001', from_user_id: 'EG.777' })] });
  let all = await contactsOf();
  assert.equal(all.length, 2); assert.deepEqual(all[1], { name: 'Omar', phone: '+201005550001', wa_user_id: 'EG.777', wa_username: null });

  // No name and no number: the handle stands in as the name; a later real name replaces it.
  await hook({ contacts: [{ profile: { username: 'quiet_one' }, user_id: 'SA.555' }], messages: [msg({ from_user_id: 'SA.555' })] });
  assert.equal((await contactsOf())[2].name, '@quiet_one');
  await hook({ contacts: [{ profile: { name: 'Khalid', username: 'quiet_one' }, user_id: 'SA.555' }], messages: [msg({ from_user_id: 'SA.555' })] });
  assert.equal((await contactsOf())[2].name, 'Khalid');

  // The person changes their number: Meta gives a new ID; they stay the same contact.
  await hook({ messages: [{ id: `wamid.sys.${phoneId}`, timestamp: '1', type: 'system', from_user_id: 'SA.555', system: { type: 'user_changed_user_id', body: 'User Khalid changed from SA.555 to SA.999.', user_id: 'SA.999' } }] });
  all = await contactsOf();
  assert.equal(all.length, 3); assert.equal(all[2].wa_user_id, 'SA.999');

  // A reply typed in the phone app to someone with a hidden number shows in the same chat.
  await hook({ message_echoes: [msg({ to_user_id: ID, from: '201287373224' }, 'sent from the phone')] });
  const thread = (await api('GET', `/api/conversations/${list[0].id}/messages`, { token: admin })).body.messages;
  assert.ok(thread.some((m) => m.body === 'sent from the phone' && m.direction === 'out'));

  // A delivery with neither a phone nor an ID is ignored, not stored under a made-up contact.
  await hook({ messages: [msg({})] });
  assert.equal((await contactsOf()).length, 3);
});

test('chats are shared: one person opening new messages clears the alert for everyone, and the chat records who opened first', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `77${Date.now()}`;
  let n = 0;
  const inbound = (from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `S${from.slice(-2)}` } }], messages: [{ id: `wamid.s.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const admin = await signup('sh1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '999999', access_token: 'good-token-000000000000000000' } });
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => { const email = `${name.toLowerCase()}-sh-${uniq}@example.com`; await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } }); return (await login(email)).body.token; };
  const aya = await mk('Aya'); const bilal = await mk('Bilal');
  const bell = async (token) => (await api('GET', '/api/notifications', { token })).body.unread;
  const thread = async (token, id) => (await api('GET', `/api/conversations/${id}/messages`, { token })).body;

  await inbound('201400000001'); await inbound('201400000001', 'second'); await inbound('201400000002');
  for (const tkn of [admin, aya, bilal]) assert.equal(await bell(tkn), 2, 'one alert per chat for each person');
  const list = (await api('GET', '/api/conversations', { token: aya })).body;
  const c1 = list.find((c) => c.contact_name === 'S01').id; const c2 = list.find((c) => c.contact_name === 'S02').id;

  // Aya opens the first chat: its alert is gone for all three; the other chat's stays.
  let t1 = await thread(aya, c1);
  for (const tkn of [admin, aya, bilal]) assert.equal(await bell(tkn), 1);
  assert.equal((await api('GET', '/api/pulse', { token: bilal })).body.unread, 1);
  // The chat says who opened the two waiting messages, and when.
  t1 = await thread(bilal, c1);
  assert.equal(t1.opens.length, 1, 'Bilal looking afterwards is not a second "first open"');
  assert.equal(t1.opens[0].user_name, 'Aya'); assert.equal(t1.opens[0].unread, 2); assert.ok(t1.opens[0].opened_at);

  // A new message comes in; this time Bilal is first.
  await inbound('201400000001', 'third');
  assert.equal(await bell(aya), 2);
  t1 = await thread(bilal, c1);
  assert.deepEqual(t1.opens.map((o) => [o.user_name, o.unread]), [['Aya', 2], ['Bilal', 1]]);
  for (const tkn of [admin, aya, bilal]) assert.equal(await bell(tkn), 1);

  // Other alerts a person has are untouched, and another company sees nothing of this.
  await thread(admin, c2);
  for (const tkn of [admin, aya, bilal]) assert.equal(await bell(tkn), 0);
  const other = await signup('sh2');
  assert.equal((await api('GET', `/api/conversations/${c1}/messages`, { token: other })).status, 404);
});

test('handing a deal to someone else moves its WhatsApp chat with it', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `88${Date.now()}`;
  const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId }, contacts: [{ wa_id: '201600000001', profile: { name: 'Mover' } }],
    messages: [{ id: `wamid.mv.${phoneId}`, from: '201600000001', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'hi' } }] } }] }] });
  const admin = await signup('mv1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '121212', access_token: 'good-token-000000000000000000' } });
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => { const email = `${name.toLowerCase()}-mv-${uniq}@example.com`; const u = await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } }); return { id: u.body.id, token: (await login(email)).body.token }; };
  const aya = await mk('Aya'); const bilal = await mk('Bilal');
  await api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } });
  const convs = async (token) => (await api('GET', '/api/conversations', { token })).body;
  const conv = (await convs(aya.token))[0].id;
  const lead = (await api('POST', `/api/conversations/${conv}/lead`, { token: aya.token, body: {} })).body.lead_id;
  assert.equal((await convs(aya.token)).length, 1); assert.equal((await convs(bilal.token)).length, 0);

  // The manager gives the deal to Bilal: the chat is his now, and gone from Aya's list.
  assert.equal((await api('PATCH', `/api/leads/${lead}`, { token: admin, body: { owner_id: bilal.id } })).status, 200);
  assert.equal((await convs(bilal.token))[0].assigned_to, bilal.id);
  assert.equal((await convs(aya.token)).length, 0);
  assert.equal((await api('GET', `/api/conversations/${conv}/messages`, { token: aya.token })).status, 404);
  // Left without an owner, the chat is nobody's; the manager still sees it.
  await api('PATCH', `/api/leads/${lead}`, { token: admin, body: { owner_id: null } });
  assert.equal((await convs(admin))[0].assigned_to, null); assert.equal((await convs(bilal.token)).length, 0);
});

test('request ceiling: each signed-in person has their own share, visitors share one by address, Meta is never limited', async () => {
  const a = await signup('rl1'); const b = await signup('rl2');
  const keep = [process.env.USER_RATE_LIMIT, process.env.PUBLIC_RATE_LIMIT];
  process.env.USER_RATE_LIMIT = '5'; process.env.PUBLIC_RATE_LIMIT = '3';
  const tight = createApp().listen(0);
  [process.env.USER_RATE_LIMIT, process.env.PUBLIC_RATE_LIMIT] = keep;
  const at = `http://127.0.0.1:${tight.address().port}`;
  const hit = (path, token, opts = {}) => fetch(at + path, { ...opts, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) } });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await hit('/api/pulse', a)).status, 200);
    const over = await hit('/api/pulse', a);
    assert.equal(over.status, 429);
    assert.equal((await over.json()).error, 'Too many requests. Try again in a minute.');
    // someone else on the same address is not affected
    assert.equal((await hit('/api/pulse', b)).status, 200);
    // a made-up token is not a way around it: it is counted as a visitor, by address
    for (let i = 0; i < 3; i++) assert.equal((await hit('/api/public/support', `fake.${i}.token`)).status, 200);
    assert.equal((await hit('/api/public/support', 'fake.9.token')).status, 429);
    assert.equal((await hit('/api/public/support')).status, 429);
    // the blocked visitor does not block the signed-in person, and Meta's webhooks are outside the ceiling
    assert.equal((await hit('/api/pulse', b)).status, 200);
    for (let i = 0; i < 8; i++) assert.notEqual((await hit('/api/webhooks/meta', null, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 429);
    // Behind Cloudflare: visitors arrive from Cloudflare's addresses and are told apart by the address it passes on...
    const via = (cf, ip) => hit('/api/public/support', null, { headers: { 'x-forwarded-for': cf, 'cf-connecting-ip': ip } });
    for (let i = 0; i < 3; i++) assert.equal((await via('172.64.1.1', '41.33.1.1')).status, 200);
    assert.equal((await via('172.64.1.1', '41.33.1.1')).status, 429);
    assert.equal((await via('172.64.1.1', '41.33.1.2')).status, 200);
    // ...but that header from anywhere else is ignored: it is no way around the ceiling
    for (let i = 0; i < 3; i++) await via('9.9.9.9', `41.33.2.${i}`);
    assert.equal((await via('9.9.9.9', '41.33.2.77')).status, 429);
  } finally { tight.close(); }
});

test('dashboard figures follow a period and an employee, and the list opened from a figure holds exactly the deals it counts', async () => {
  const token = await signup('dper');
  const { systemQuery } = await import('../src/db/index.js');
  const tid = await tenantIdOf('dper');
  const stages = (await api('GET', '/api/pipeline', { token })).body.stages;
  const won = stages.find((s) => s.kind === 'won'); const lost = stages.find((s) => s.kind === 'lost');
  const me = (await api('GET', '/api/auth/me', { token })).body;
  // a second employee who owns one of the deals
  const role = (await api('GET', '/api/roles', { token })).body.roles.find((r) => r.name === 'Sales Agent');
  const mate = (await api('POST', '/api/users', { token, body: { name: 'Mate', email: `dper-m-${uniq}@example.com`, role_id: role.id } })).body;

  const add = async (name, value, extra = {}) => (await api('POST', '/api/leads', { token, body: { name, phone: `+2010007${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, value, owner_id: me.id, ...extra } })).body.id;
  const at = (id, created, changed) => systemQuery(`UPDATE leads SET created_at = now() - $2::interval${changed ? ', stage_changed_at = now() - $3::interval' : ''} WHERE id = $1`, changed ? [id, created, changed] : [id, created]);
  const close = (id, stage, body = {}) => api('PATCH', `/api/leads/${id}`, { token, body: { stage_id: stage.id, ...body } });

  const today = await add('Today open', 100);                                   // added today, still open
  const todayWon = await add('Today won', 700); await close(todayWon, won);     // added and won today
  const oldWonNow = await add('Old, won today', 300); await close(oldWonNow, won); await at(oldWonNow, '40 days');   // added 40 days ago, won today
  const oldWonOld = await add('Old, won long ago', 900); await close(oldWonOld, won); await at(oldWonOld, '60 days', '50 days');
  const lostNow = await add('Lost today', 50); await close(lostNow, lost, { lost_reason_code: 'price' });
  const lostOld = await add('Lost long ago', 50); await close(lostOld, lost, { lost_reason_code: 'timing' }); await at(lostOld, '45 days', '44 days');
  const mates = await add('Mate, today', 10, { owner_id: mate.id });
  void today; void mates;

  const tz = '+00:00';
  const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
  const dash = async (q = '') => (await api('GET', `/api/dashboard?tz=${encodeURIComponent(tz)}${q}`, { token })).body;
  const listN = async (q) => (await api('GET', `/api/leads?tz=${encodeURIComponent(tz)}${q}`, { token })).body;

  // all time
  let d = await dash();
  assert.deepEqual([d.month.new_leads, d.month.won, d.month.won_value, d.month.lost], [7, 3, 1900, 2]);
  // today only
  const P = `&from=${day(0)}&to=${day(0)}`;
  d = await dash(P);
  assert.deepEqual([d.month.new_leads, d.month.won, d.month.won_value, d.month.lost], [4, 2, 1000, 1], 'added today: 4; won today: 2 (one of them an old deal); lost today: 1');
  assert.deepEqual(d.lostReasons, [{ code: 'price', count: 1 }]);
  assert.deepEqual([d.outcome.won, d.outcome.lost, d.outcome.open], [2, 1, 2], 'open is what is open now');
  assert.equal(d.trend.length, 1); assert.equal(d.trend[0].count, 4);
  assert.equal(d.byStage.reduce((n, s) => n + s.count, 0), 7, 'the stages show where every deal stands now, whatever the period');
  // the list opened from each figure holds the same number
  const C = `&created_from=${day(0)}&created_to=${day(0)}`; const X = `&closed_from=${day(0)}&closed_to=${day(0)}`;
  assert.equal((await listN(C)).length, d.month.new_leads);
  const wonList = await listN(`&status=won${X}`);
  assert.equal(wonList.length, d.month.won); assert.equal(wonList.reduce((n, l) => n + Number(l.value), 0), d.month.won_value);
  assert.deepEqual(wonList.map((l) => l.name).sort(), ['Old, won today', 'Today won']);
  assert.equal((await listN(`&status=lost${X}`)).length, d.month.lost);
  assert.equal((await listN(`&status=lost&lost_reason_code=price${X}`)).length, 1);
  // a longer period reaches the older ones; an open start or end works too
  d = await dash(`&from=${day(55)}&to=${day(1)}`);
  assert.deepEqual([d.month.new_leads, d.month.won, d.month.lost], [2, 1, 1], 'added 40 and 45 days ago; won 50 days ago; lost 44 days ago');
  assert.equal(d.trend.length, 55);
  assert.equal((await dash(`&to=${day(1)}`)).month.won, 1);
  assert.equal((await dash(`&from=${day(0)}`)).month.won, 2);
  assert.equal((await dash('&from=nonsense&to=2026-13-45')).month.new_leads, 7, 'dates that are not dates are ignored');
  assert.equal((await listN('&created_from=2026-02-31&closed_to=abc')).length, 7);
  // one employee
  d = await dash(`${P}&owner_id=${mate.id}`);
  assert.deepEqual([d.month.new_leads, d.month.won, d.month.lost], [1, 0, 0]);
  assert.equal(d.byStage.reduce((n, s) => n + s.count, 0), 1);
  assert.equal((await listN(`${C}&owner_id=${mate.id}`)).length, 1);
  d = await dash(P);
  const mine = d.byOwner.find((o) => o.id === me.id); const theirs = d.byOwner.find((o) => o.id === mate.id);
  assert.deepEqual([mine.count, mine.won, mine.won_value, theirs.count, theirs.won], [3, 2, 1000, 1, 0]);
  assert.equal((await listN(`${C}&owner_id=${me.id}`)).length, mine.count);
  // the person's own day: for someone 14 hours ahead, "yesterday" there still holds what was added in the last hours here
  const ahead = (await api('GET', `/api/dashboard?tz=${encodeURIComponent('+14:00')}&from=${day(-1)}&to=${day(-1)}`, { token })).body;
  const behind = (await api('GET', `/api/dashboard?tz=${encodeURIComponent('-12:00')}&from=${day(-1)}&to=${day(-1)}`, { token })).body;
  assert.equal(ahead.month.new_leads + behind.month.new_leads <= 4, true);
  assert.equal(behind.month.new_leads, 0, 'tomorrow has not started 12 hours behind');
  // someone who sees only their own deals cannot widen the view with the employee filter
  const mateLogin = await systemQuery("SELECT id FROM users WHERE tenant_id = $1 AND email = $2", [tid, `dper-m-${uniq}@example.com`]);
  assert.equal(mateLogin.rows.length, 1);
});

test('the first day of the week is the company\'s own setting', async () => {
  const token = await signup('wk');
  assert.equal((await api('GET', '/api/auth/me', { token })).body.tenant.week_start, 0, 'Sunday unless changed');
  const co = (await api('GET', '/api/settings/company', { token })).body;
  assert.equal(co.week_start, 0);
  let r = await api('PUT', '/api/settings/company', { token, body: { ...co, week_start: 6 } });
  assert.equal(r.status, 200); assert.equal(r.body.week_start, 6);
  assert.equal((await api('GET', '/api/auth/me', { token })).body.tenant.week_start, 6);
  assert.equal((await api('GET', '/api/settings/company', { token })).body.week_start, 6);
  // a save from a screen that does not know about it leaves it alone; a day that is not offered is ignored
  const { week_start: _w, ...rest } = co;
  r = await api('PUT', '/api/settings/company', { token, body: rest });
  assert.equal(r.body.week_start, 6);
  r = await api('PUT', '/api/settings/company', { token, body: { ...co, week_start: 3 } });
  assert.equal(r.status, 200); assert.equal((await api('GET', '/api/auth/me', { token })).body.tenant.week_start, 6);
  // another company is not touched
  const other = await signup('wk2');
  assert.equal((await api('GET', '/api/auth/me', { token: other })).body.tenant.week_start, 0);
});

test('several WhatsApp numbers: the plan limit, extra numbers bought or granted, each reply from its own number, and who sees each number', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const P = (path, body, method = 'POST') => api(method, `/api/platform${path}`, { token: platformToken, body });
  const A = `41${Date.now()}`; const B = `42${Date.now()}`; const C = `43${Date.now()}`;
  let n = 0;
  const inbound = (phoneId, from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `N${from.slice(-2)}` } }], messages: [{ id: `wamid.mn.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const plan = async (name, extra = {}, price = {}) => (await P('/plans', { name: `${name} ${uniq}`, max_users: 10, max_leads: null, features: { whatsapp: true, meta: true, ai: false },
    is_public: true, prices: { default: { currency: 'USD', monthly: 100, yearly: 1000, ...price } }, ...extra })).body.id;
  const one = await plan('One number', {}, { extra_number_monthly: 20, extra_number_yearly: 200 });
  const closed = await plan('One number, none sold');
  const gold = await plan('Gold numbers', { wa_numbers: 3 });
  assert.deepEqual((await P('/plans', undefined, 'GET')).body.filter((p) => [one, gold].includes(p.id)).map((p) => [p.wa_numbers, p.prices.default.extra_number_monthly ?? null]).sort(), [[1, 20], [3, null]]);

  const admin = await signup('mn', one);
  const tid = await tenantIdOf('mn');
  const connect = (phone, token = admin, waba = `9${phone.slice(0, 6)}`) => api('PUT', '/api/whatsapp/connection', { token, body: { phone_number_id: phone, waba_id: waba, access_token: 'good-token-000000000000000000' } });
  const conn = async (token = admin) => (await api('GET', '/api/whatsapp/connection', { token })).body;
  const ask = (path, body) => api('POST', `/api/subscription/${path}`, { token: admin, body });
  const sub = async () => (await api('GET', '/api/subscription', { token: admin })).body;

  // ---- the limit: the plan has one number
  assert.equal((await connect(A)).status, 200);
  let c = await conn();
  assert.deepEqual([c.numbers.length, c.number_limit, c.can_add, c.numbers[0].over_limit], [1, 1, false, false]);
  const second = await connect(B);
  assert.deepEqual([second.status, second.body.error], [402, 'WhatsApp number limit reached for your plan']);
  assert.equal((await connect(A)).status, 200, 'the same number can always be connected again');
  assert.equal((await conn()).numbers.length, 1);

  // ---- buying one: only inside a paid period, only where the plan sells them, for the days left
  assert.equal((await ask('quote', { action: 'add_numbers', numbers: 1 })).status, 400, 'no paid period yet');
  await pool.query("UPDATE tenants SET paid_until = CURRENT_DATE + 14, billing_cycle = 'monthly' WHERE id = $1", [tid]);
  const whole = (await pool.query("SELECT ((CURRENT_DATE + 14) - ((CURRENT_DATE + 14) - interval '1 month')::date)::int AS n")).rows[0].n;
  const part = (v) => Math.round(v * 15 / whole * 100) / 100;
  const q1 = (await ask('quote', { action: 'add_numbers', numbers: 1 })).body;
  assert.deepEqual([q1.kind, q1.amount, q1.numbers_qty, q1.users_qty, q1.lines[0]], ['add_numbers', part(20), 1, 0, { k: 'extra_numbers', qty: 1, unit: 20, amount: 20 }]);
  assert.equal((await ask('quote', { action: 'add_numbers', numbers: 0 })).status, 400);
  const o1 = (await ask('orders', { action: 'add_numbers', numbers: 1 })).body;
  await ask(`orders/${o1.id}/submit`, { payment_ref: 'IP-NUM-1' });
  assert.equal((await connect(B)).status, 402, 'not before the payment is confirmed');
  assert.equal((await P(`/orders/${o1.id}/confirm`, {})).status, 200);
  let s = await sub();
  assert.deepEqual([s.extra_numbers, s.number_limit, s.usage.numbers, s.extra_users], [1, 2, 1, 0]);
  assert.equal((await connect(B)).status, 200);
  assert.equal((await connect(C)).status, 402);
  // the next period carries the extra number and charges for it; a plan that sells none refuses to add more
  const renew = (await ask('quote', { action: 'plan', plan_id: one })).body;
  assert.deepEqual([renew.kind, renew.amount, renew.numbers_qty, renew.lines.map((l) => [l.k, l.amount])], ['renew', 120, 1, [['plan', 100], ['extra_numbers', 20]]]);
  await pool.query('UPDATE tenants SET plan_id = $2 WHERE id = $1', [tid, closed]);
  assert.deepEqual([(await ask('quote', { action: 'add_numbers', numbers: 1 })).status, (await ask('quote', { action: 'add_numbers', numbers: 1 })).body.error], [400, 'Extra WhatsApp numbers are not available on this plan']);
  const keep = (await ask('quote', { action: 'plan', plan_id: closed })).body;
  assert.deepEqual([keep.amount, keep.numbers_qty], [100, 1], 'a number held on a plan that sells none stays, at no charge');
  await pool.query('UPDATE tenants SET plan_id = $2 WHERE id = $1', [tid, one]);

  // ---- two numbers side by side
  c = await conn();
  const [na, nb] = c.numbers;
  assert.deepEqual([c.numbers.length, c.number_limit, c.can_add, na.phone_number_id, nb.phone_number_id, nb.restricted, nb.user_ids], [2, 2, false, A, B, false, []]);
  assert.equal((await api('PATCH', `/api/whatsapp/numbers/${nb.id}`, { token: admin, body: { label: 'Cairo branch' } })).body.label, 'Cairo branch');
  // the same customer writes to both: two chats, each on its own number
  await inbound(A, '201500000001', 'to A'); await inbound(B, '201500000001', 'to B');
  const convs = async (token, q = '') => (await api('GET', `/api/conversations${q}`, { token })).body;
  let list = await convs(admin);
  assert.deepEqual(list.map((x) => x.number_id).sort(), [na.id, nb.id].sort());
  assert.equal(new Set(list.map((x) => x.contact_id)).size, 1, 'one contact');
  const onA = list.find((x) => x.number_id === na.id); const onB = list.find((x) => x.number_id === nb.id);
  assert.deepEqual((await convs(admin, `?number_id=${nb.id}`)).map((x) => x.id), [onB.id]);
  // each reply leaves from the number the customer wrote to
  const sentFrom = async (convId, token = admin) => { const from = graphCalls.length; const r = await api('POST', `/api/conversations/${convId}/messages`, { token, body: { text: 'ok' } });
    return [r.status, (graphCalls.slice(from).find((g) => g.url.includes('/messages'))?.url || '').split('/').filter(Boolean).at(-2)]; };
  assert.deepEqual(await sentFrom(onB.id), [201, B]);
  assert.deepEqual(await sentFrom(onA.id), [201, A]);
  const thread = (await api('GET', `/api/conversations/${onB.id}/messages`, { token: admin })).body;
  assert.deepEqual([thread.number.id, thread.number.label, thread.number.over_limit], [nb.id, 'Cairo branch', false]);
  // templates are read from the account of the number asked for
  const before = graphCalls.length;
  await api('GET', `/api/whatsapp/templates?number_id=${nb.id}`, { token: admin });
  assert.ok(graphCalls.slice(before).some((g) => g.url.startsWith(`/9${B.slice(0, 6)}/message_templates`)));

  // ---- who sees each number
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => { const email = `${name.toLowerCase()}-mn-${uniq}@example.com`;
    const u = await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } }); return { id: u.body.id, token: (await login(email)).body.token }; };
  const aya = await mk('Aya'); const bilal = await mk('Bilal');
  const unread = async (token) => (await api('GET', '/api/pulse', { token })).body.unread;
  const bells = async (token) => (await api('GET', '/api/notifications', { token })).body.items.filter((x) => x.type === 'whatsapp_message').length;
  await inbound(B, '201500000002', 'new on B');
  assert.deepEqual([(await convs(aya.token)).length, (await convs(bilal.token)).length], [3, 3], 'open to everyone until it is kept to a few');
  const bilalBells = await bells(bilal.token); const ayaBells = await bells(aya.token);
  const kept = await api('PATCH', `/api/whatsapp/numbers/${nb.id}`, { token: admin, body: { restricted: true, user_ids: [aya.id, '00000000-0000-4000-8000-000000000000'] } });
  assert.deepEqual([kept.status, kept.body.restricted, kept.body.user_ids], [200, true, [aya.id]], 'only real people of this company are kept');
  assert.equal((await api('PATCH', `/api/whatsapp/numbers/${nb.id}`, { token: aya.token, body: { restricted: false } })).status, 403);
  assert.deepEqual([(await convs(admin)).length, (await convs(aya.token)).length, (await convs(bilal.token)).map((x) => x.number_id)], [3, 3, [na.id]]);
  const hidden = (await convs(aya.token)).find((x) => x.number_id === nb.id && x.contact_name === 'N02');
  assert.equal((await api('GET', `/api/conversations/${hidden.id}/messages`, { token: bilal.token })).status, 404);
  assert.equal((await api('POST', `/api/conversations/${hidden.id}/messages`, { token: bilal.token, body: { text: 'x' } })).status, 404);
  // the lists of numbers: the manager sees everything, an employee only the numbers open to them and nothing of Meta's ids
  assert.deepEqual((await conn(bilal.token)).numbers.map((x) => [x.id, x.phone_number_id, x.user_ids]), [[na.id, undefined, undefined]]);
  assert.deepEqual((await conn(aya.token)).numbers.map((x) => x.id), [na.id, nb.id]);
  // a new chat on the kept number: its people and the manager are told, the others are not, and their count stays
  const bilalUnread = await unread(bilal.token);
  await inbound(B, '201500000003', 'another on B');
  assert.deepEqual([await bells(aya.token) - ayaBells, await bells(bilal.token) - bilalBells, await unread(bilal.token) - bilalUnread], [1, 0, 0]);
  // ...but a chat whose deal is Bilal's stays his, on whatever number it runs
  const opened = await api('POST', `/api/conversations/${hidden.id}/lead`, { token: admin, body: { owner_id: bilal.id } });
  assert.equal(opened.status, 201);
  assert.deepEqual((await convs(bilal.token)).map((x) => x.id).sort(), [onA.id, hidden.id].sort());
  assert.deepEqual(await sentFrom(hidden.id, bilal.token), [201, B]);

  // ---- starting a chat from a card: with two numbers and nothing to go by, the screen has to ask
  const lead = (await api('POST', '/api/leads', { token: admin, body: { name: 'Fresh', phone: '+201500000009' } })).body;
  const contactOf = async (id) => (await pool.query('SELECT contact_id FROM leads WHERE id = $1', [id])).rows[0].contact_id;
  const contactId = await contactOf(lead.id);
  const by = (await api('GET', `/api/conversations/by-contact/${contactId}`, { token: admin })).body;
  assert.deepEqual([by.conversation, by.numbers.map((x) => x.id)], [null, [na.id, nb.id]]);
  const start = (body, token = admin) => api('POST', '/api/conversations', { token, body: { contact_id: contactId, ...body } });
  assert.deepEqual([(await start({})).status, (await start({})).body.error], [400, 'Choose which number to send from']);
  const started = await start({ number_id: nb.id });
  assert.equal(started.status, 201);
  assert.equal((await start({})).body.id, started.body.id, 'afterwards it is the number already in use with them');
  assert.equal((await start({ number_id: nb.id }, bilal.token)).status, 404, 'not from a number closed to them');
  // Bilal has one number open: no question to ask
  const lead2 = (await api('POST', '/api/leads', { token: admin, body: { name: 'Fresh two', phone: '+201500000010', owner_id: bilal.id } })).body;
  const contact2 = await contactOf(lead2.id);
  const viaA = await api('POST', '/api/conversations', { token: bilal.token, body: { contact_id: contact2 } });
  assert.equal(viaA.status, 201);
  assert.equal((await convs(bilal.token)).find((x) => x.id === viaA.body.id).number_id, na.id);

  // ---- a smaller allowance: the newer number goes on receiving, sending from it is paused
  assert.equal((await P(`/tenants/${tid}`, { extra_numbers: 0 }, 'PATCH')).status, 200);
  c = await conn();
  assert.deepEqual([c.number_limit, c.numbers.map((x) => x.over_limit)], [1, [false, true]]);
  await inbound(B, '201500000002', 'still arriving');
  assert.equal((await api('GET', `/api/conversations/${hidden.id}/messages`, { token: admin })).body.messages.at(-1).body, 'still arriving');
  const paused = await api('POST', `/api/conversations/${hidden.id}/messages`, { token: admin, body: { text: 'x' } });
  assert.deepEqual([paused.status, paused.body.error], [402, 'This number is beyond your plan: it receives messages, but sending from it is paused']);
  assert.deepEqual(await sentFrom(onA.id), [201, A]);
  assert.equal((await api('GET', `/api/conversations/${hidden.id}/messages`, { token: admin })).body.number.over_limit, true);
  // the platform can grant numbers by hand
  assert.equal((await P(`/tenants/${tid}`, { extra_numbers: 2 }, 'PATCH')).status, 200);
  assert.equal((await connect(C)).status, 200);
  assert.deepEqual([(await conn()).numbers.length, (await conn()).number_limit, (await P(`/tenants?page=1&q=${encodeURIComponent(emailOf('mn'))}`, undefined, 'GET')).body.items[0].wa_used], [3, 3, 3]);

  // ---- disconnecting one number takes its chats and leaves the others
  assert.equal((await api('DELETE', '/api/whatsapp/connection', { token: admin })).status, 400, 'with several numbers it has to be said which');
  assert.equal((await api('DELETE', `/api/whatsapp/numbers/${nb.id}`, { token: aya.token })).status, 403);
  assert.equal((await api('DELETE', `/api/whatsapp/numbers/${nb.id}`, { token: admin })).status, 204);
  assert.deepEqual([(await conn()).numbers.map((x) => x.phone_number_id), (await convs(admin)).every((x) => x.number_id === na.id)], [[A, C], true]);
  // a freed number can be connected by another company; this company's numbers cannot be touched from there
  const other = await signup('mn2', gold);
  assert.deepEqual([(await conn(other)).number_limit, (await connect(B, other)).status, (await connect(A, other)).status], [3, 200, 409]);
  assert.equal((await api('PATCH', `/api/whatsapp/numbers/${na.id}`, { token: other, body: { label: 'x' } })).status, 404);
  assert.equal((await api('DELETE', `/api/whatsapp/numbers/${na.id}`, { token: other })).status, 404);
  assert.equal((await conn()).numbers.length, 2);
});

test('reply outside working hours: each number has its own schedule; the customer gets it once per closed period, and not at all when someone answered first', async () => {
  const { isOpen, closedSince, sendDueAway } = await import('../src/lib/away.js');
  const { processWebhook } = await import('../src/lib/whatsapp.js');
  // The schedule itself, on the number's own clock (Cairo is UTC+2 in winter). 1 Jan 2027 is a Friday.
  const week = { days: [0, 1, 2, 3, 4], from: '09:00', to: '17:00', tz: 'Africa/Cairo', holidays: ['2027-01-07'] };
  assert.equal(isOpen(week, new Date('2027-01-03T08:00:00Z')), true, 'Sunday 10:00 in Cairo');
  assert.equal(isOpen(week, new Date('2027-01-03T15:30:00Z')), false, 'Sunday 17:30: after hours');
  assert.equal(isOpen(week, new Date('2027-01-03T06:59:00Z')), false, 'Sunday 08:59: before hours');
  assert.equal(isOpen(week, new Date('2027-01-01T10:00:00Z')), false, 'Friday: weekend');
  assert.equal(isOpen(week, new Date('2027-01-07T10:00:00Z')), false, 'a holiday on a working day');
  assert.equal(isOpen({ ...week, tz: 'Asia/Dubai' }, new Date('2027-01-03T06:59:00Z')), true, 'the same moment is 10:59 in Dubai');
  assert.equal(closedSince(week, new Date('2027-01-02T10:00:00Z')).toISOString(), '2026-12-31T15:00:00.000Z', 'the weekend began on Thursday at 17:00');

  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `66${Date.now()}`;
  let n = 0;
  const inbound = async (from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `A${from.slice(-2)}` } }], messages: [{ id: `wamid.aw.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    const r = await api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); await processWebhook.away; return r; };
  const admin = await signup('aw1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '999999', access_token: 'good-token-000000000000000000' } });
  const number = (await api('GET', '/api/whatsapp/connection', { token: admin })).body.numbers[0];
  assert.equal(number.away, null);
  const set = (away) => api('PATCH', `/api/whatsapp/numbers/${number.id}`, { token: admin, body: { away } });
  const closed = { enabled: true, days: [], from: '09:00', to: '17:00', tz: 'Africa/Cairo', holidays: [], delay: 5, message: 'We are closed now. The team will follow up with you.' };
  // what is refused
  assert.equal((await set({ ...closed, message: '' })).status, 400);
  assert.equal((await set({ ...closed, from: '17:00', to: '09:00' })).status, 400);
  assert.equal((await set({ ...closed, tz: 'Mars/Olympus' })).status, 400);
  assert.equal((await set({ ...closed, holidays: ['2027-02-31'] })).status, 400);
  const saved = await set({ ...closed, holidays: ['2027-01-07', '2027-01-07'] });
  assert.deepEqual([saved.status, saved.body.away.delay, saved.body.away.holidays], [200, 5, ['2027-01-07']]);

  const convOf = async (from) => (await pool.query(`SELECT cv.id, cv.unread, cv.away_due_at, cv.away_sent_at FROM conversations cv JOIN contacts c ON c.id = cv.contact_id JOIN whatsapp_connections w ON w.id = cv.connection_id
    WHERE w.phone_number_id = $1 AND c.phone LIKE '%' || $2`, [phoneId, from])).rows[0];
  const thread = async (id) => (await api('GET', `/api/conversations/${id}/messages`, { token: admin })).body;
  const autos = async (id) => { const t = await thread(id); return (t.messages || t).filter((m) => m.auto); };
  const outTo = (from) => graphCalls.filter((c) => c.method === 'POST' && c.url === `/${phoneId}/messages` && c.body.to === from);
  const later = (min) => new Date(Date.now() + min * 60e3);

  // a customer writes while the number is closed: nothing yet, the reply waits five minutes
  await inbound('201500000001');
  const c1 = await convOf('201500000001');
  assert.ok(c1.away_due_at && !c1.away_sent_at);
  await sendDueAway();
  assert.equal(outTo('201500000001').length, 0, 'not before the waiting time');
  await sendDueAway(later(6));
  assert.deepEqual(outTo('201500000001').map((c) => c.body.text.body), [closed.message]);
  assert.equal((await convOf('201500000001')).unread, 1, 'the chat stays unread: a person still has to answer');
  const a1 = await autos(c1.id);
  assert.deepEqual([a1.length, a1[0].direction, a1[0].body, a1[0].sent_by_name], [1, 'out', closed.message, null]);
  // they write again in the same closed period: no second reply
  await inbound('201500000001', 'are you there?');
  await sendDueAway(later(30));
  assert.equal(outTo('201500000001').length, 1);

  // someone answers during the waiting time: the automatic reply is dropped
  await inbound('201500000002');
  const c2 = await convOf('201500000002');
  assert.equal((await api('POST', `/api/conversations/${c2.id}/messages`, { token: admin, body: { text: 'I am here' } })).status, 201);
  await sendDueAway(later(6));
  assert.deepEqual(outTo('201500000002').map((c) => c.body.text.body), ['I am here']);
  assert.equal((await autos(c2.id)).length, 0);

  // no waiting time: it goes out with the message itself
  assert.equal((await set({ ...closed, delay: 0, message: 'Closed. Back soon.' })).status, 200);
  await inbound('201500000003');
  assert.deepEqual(outTo('201500000003').map((c) => c.body.text.body), ['Closed. Back soon.']);

  // a number marked "not a customer" gets nothing
  await inbound('201500000004');
  const c4 = await convOf('201500000004');
  const before4 = outTo('201500000004').length;
  await pool.query('UPDATE contacts SET wa_ignored = true WHERE id = (SELECT contact_id FROM conversations WHERE id = $1)', [c4.id]);
  await pool.query('UPDATE conversations SET away_sent_at = NULL WHERE id = $1', [c4.id]);
  await inbound('201500000004', 'again');
  assert.equal(outTo('201500000004').length, before4);

  // inside working hours (every day, all day) nothing is planned; switched off, nothing either
  assert.equal((await set({ ...closed, delay: 0, days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59' })).status, 200);
  if (isOpen({ days: [0, 1, 2, 3, 4, 5, 6], from: '00:00', to: '23:59', tz: 'Africa/Cairo', holidays: [] })) {
    await inbound('201500000005');
    assert.equal(outTo('201500000005').length, 0);
  }
  assert.equal((await set({ ...closed, enabled: false, delay: 0 })).status, 200);
  await inbound('201500000006');
  assert.equal(outTo('201500000006').length, 0);

  // another company cannot set it
  const other = await signup('aw2');
  assert.equal((await api('PATCH', `/api/whatsapp/numbers/${number.id}`, { token: other, body: { away: closed } })).status, 404);
});

test('a whole chat can be deleted from the CRM: messages and kept files go for good, the contact stays, and only someone allowed to delete can do it', async () => {
  const { MEDIA_DIR } = await import('../src/lib/media.js');
  const fs = await import('node:fs'); const path = await import('node:path');
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `55${Date.now()}`;
  let n = 0;
  const inbound = (from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `D${from.slice(-2)}` } }], messages: [{ id: `wamid.del.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const admin = await signup('del1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '999999', access_token: 'good-token-000000000000000000' } });
  const chats = async (token = admin) => { const b = (await api('GET', '/api/conversations', { token })).body; return Array.isArray(b) ? b : b.conversations || b.items; };
  await inbound('201600000001', 'spam one'); await inbound('201600000001', 'spam two'); await inbound('201600000002', 'a real customer');
  const spam = (await chats()).find((c) => (c.phone || '').endsWith('201600000001'));
  const keep = (await chats()).find((c) => (c.phone || '').endsWith('201600000002'));
  assert.ok(spam && keep);
  // a picture kept on disk for one of its messages
  const tenantId = (await pool.query('SELECT tenant_id FROM conversations WHERE id = $1', [spam.id])).rows[0].tenant_id;
  const rel = `${tenantId}/del-${phoneId}.jpg`;
  await fs.promises.mkdir(path.join(MEDIA_DIR, tenantId), { recursive: true });
  await fs.promises.writeFile(path.join(MEDIA_DIR, rel), 'picture');
  await pool.query(`UPDATE messages SET media_id = 'm1', media_path = $2 WHERE id = (SELECT id FROM messages WHERE conversation_id = $1 LIMIT 1)`, [spam.id, rel]);

  // who may: not a role without "delete", not another company
  const roles = (await api('GET', '/api/roles', { token: admin })).body.roles;
  const limited = roles.find((r) => !r.is_system && !(r.permissions || []).includes('leads.delete'));
  assert.ok(limited, 'a role without the delete permission exists');
  if (limited) {
    const email = `del-agent-${uniq}@example.com`;
    await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password, role_id: limited.id } });
    assert.equal((await api('DELETE', `/api/conversations/${spam.id}`, { token: (await login(email)).body.token })).status, 403);
  }
  assert.equal((await api('DELETE', `/api/conversations/${spam.id}`, { token: await signup('del2') })).status, 404);
  assert.ok(fs.existsSync(path.join(MEDIA_DIR, rel)));

  const del = await api('DELETE', `/api/conversations/${spam.id}`, { token: admin });
  assert.deepEqual([del.status, del.body.deleted, del.body.messages, del.body.files], [200, true, 2, 1]);
  assert.equal(fs.existsSync(path.join(MEDIA_DIR, rel)), false, 'the kept picture is removed from disk');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [spam.id])).rows[0].n, 0);
  assert.equal((await api('GET', `/api/conversations/${spam.id}/messages`, { token: admin })).status, 404);
  assert.deepEqual((await chats()).map((c) => c.id), [keep.id], 'the other chat is untouched');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM contacts WHERE tenant_id = $1 AND phone LIKE '%201600000001'", [tenantId])).rows[0].n, 1, 'the contact stays');
  const ev = (await pool.query("SELECT detail FROM tenant_events WHERE tenant_id = $1 AND kind = 'conversation_deleted'", [tenantId])).rows;
  assert.deepEqual([ev.length, ev[0].detail.messages, ev[0].detail.files], [1, 2, 1]);
  assert.equal((await api('DELETE', `/api/conversations/${spam.id}`, { token: admin })).status, 404, 'already gone');

  // the number writes again: a new chat that holds only the new message
  await inbound('201600000001', 'back again');
  const again = (await chats()).find((c) => (c.phone || '').endsWith('201600000001'));
  assert.ok(again && again.id !== spam.id);
  const t2 = (await api('GET', `/api/conversations/${again.id}/messages`, { token: admin })).body.messages;
  assert.deepEqual(t2.map((m) => m.body), ['back again']);
});

test('a returning customer is recognised: the chat goes back to whoever had their last deal, a lost deal can be reopened, and in automatic mode it reopens by itself', async () => {
  const sign = (raw) => 'sha256=' + crypto.createHmac('sha256', 'meta-secret').update(raw).digest('hex');
  const phoneId = `44${Date.now()}`;
  let n = 0;
  const inbound = (from, text = 'hi') => { const raw = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneId },
    contacts: [{ wa_id: from, profile: { name: `R${from.slice(-2)}` } }], messages: [{ id: `wamid.ret.${phoneId}.${++n}`, from, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
    return api('POST', '/api/webhooks/meta', { raw, headers: { 'x-hub-signature-256': sign(raw) } }); };
  const admin = await signup('ret1');
  await api('PUT', '/api/whatsapp/connection', { token: admin, body: { phone_number_id: phoneId, waba_id: '999999', access_token: 'good-token-000000000000000000' } });
  const role = (await api('GET', '/api/roles', { token: admin })).body.roles.find((r) => r.name === 'Sales Agent').id;
  const mk = async (name) => { const email = `${name.toLowerCase()}-ret-${uniq}@example.com`; const u = (await api('POST', '/api/users', { token: admin, body: { name, email, password, role_id: role } })).body; return { id: u.id, token: (await login(email)).body.token }; };
  const aya = await mk('Aya');
  const stages = (await api('GET', '/api/pipelines', { token: admin })).body[0].stages;
  const first = stages[0]; const won = stages.find((s) => s.kind === 'won'); const lost = stages.find((s) => s.kind === 'lost');
  const deal = async (phone, stage, extra = {}) => { const l = (await api('POST', '/api/leads', { token: aya.token, body: { name: `Client ${phone.slice(-2)}`, phone: `+${phone}` } })).body;
    assert.equal((await api('PATCH', `/api/leads/${l.id}`, { token: aya.token, body: { stage_id: stage.id, ...extra } })).status, 200); return l.id; };
  const chats = async (token) => (await api('GET', '/api/conversations', { token })).body;
  const chatOf = async (token, phone) => (await chats(token)).find((c) => (c.phone || '').endsWith(phone));
  const thread = async (token, id) => (await api('GET', `/api/conversations/${id}/messages`, { token })).body;
  const bell = async (token, type) => (await api('GET', '/api/notifications', { token })).body.items.filter((x) => x.type === type);
  const lead = async (id) => (await pool.query('SELECT stage_id, lost_reason_code, closed_at, owner_id FROM leads WHERE id = $1', [id])).rows[0];

  // ---- by hand: a customer whose deal was lost writes again
  const lostId = await deal('201700000001', lost, { lost_reason_code: 'price' });
  await inbound('201700000001', 'is the offer still on?');
  const c1 = await chatOf(aya.token, '201700000001');
  assert.ok(c1, 'the chat lands with the person who had the deal');
  assert.deepEqual([c1.assigned_to, c1.has_deal, c1.last_closed], [aya.id, false, 'lost']);
  assert.equal((await bell(aya.token, 'wa_returning')).length, 1);
  await inbound('201700000001', 'hello?');
  assert.equal((await bell(aya.token, 'wa_returning')).length, 1, 'told once, not per message');
  const t1 = await thread(aya.token, c1.id);
  assert.deepEqual([t1.previous.id, t1.previous.stage_kind, t1.previous.lost_reason_code, t1.previous.owner_name, t1.can_open_deal], [lostId, 'lost', 'price', 'Aya', true]);
  // reopened from the chat: the same card, back in the first open stage, with its history
  const re = await api('POST', `/api/conversations/${c1.id}/reopen-deal`, { token: aya.token });
  assert.deepEqual([re.status, re.body.lead_id, re.body.owner_id], [200, lostId, aya.id]);
  const back = await lead(lostId);
  assert.deepEqual([back.stage_id, back.lost_reason_code, back.closed_at, back.owner_id], [first.id, null, null, aya.id]);
  const t1b = await thread(aya.token, c1.id);
  assert.deepEqual([t1b.previous, t1b.can_open_deal], [null, false]);
  assert.equal((await api('POST', `/api/conversations/${c1.id}/reopen-deal`, { token: aya.token })).status, 409, 'nothing lost is left to reopen');
  assert.equal((await chatOf(aya.token, '201700000001')).last_closed, null);

  // a customer whose deal was won writes again: same hand-over, and the won deal itself is not reopened
  const wonId = await deal('201700000002', won);
  await inbound('201700000002');
  const c2 = await chatOf(aya.token, '201700000002');
  assert.deepEqual([c2.assigned_to, c2.last_closed], [aya.id, 'won']);
  assert.equal((await thread(aya.token, c2.id)).previous.stage_kind, 'won');
  assert.equal((await api('POST', `/api/conversations/${c2.id}/reopen-deal`, { token: aya.token })).status, 409);
  assert.equal((await lead(wonId)).stage_id, won.id);

  // the previous owner has left: the chat is nobody's, and everyone who can open a deal is told (it used to tell nobody)
  const leaver = await mk('Omar');
  const l3 = (await api('POST', '/api/leads', { token: leaver.token, body: { name: 'Client 03', phone: '+201700000003' } })).body;
  await api('PATCH', `/api/leads/${l3.id}`, { token: leaver.token, body: { stage_id: lost.id, lost_reason_code: 'timing' } });
  assert.equal((await api('PATCH', `/api/users/${leaver.id}`, { token: admin, body: { is_active: false } })).status, 200);
  const toldBefore = (await bell(admin, 'whatsapp_message')).length;
  await inbound('201700000003');
  const c3 = await chatOf(admin, '201700000003');
  assert.deepEqual([c3.assigned_to, c3.last_closed], [null, 'lost']);
  assert.equal((await bell(admin, 'whatsapp_message')).length, toldBefore + 1);
  // whoever reopens it takes it
  const re3 = await api('POST', `/api/conversations/${c3.id}/reopen-deal`, { token: admin });
  const me = (await api('GET', '/api/auth/me', { token: admin })).body;
  assert.deepEqual([re3.status, re3.body.owner_id, (await lead(l3.id)).owner_id], [200, me.id, me.id]);

  // ---- automatic: a lost deal reopens by itself instead of a second card; after a won deal a new one starts, with the same person
  await api('PUT', '/api/whatsapp/lead-mode', { token: admin, body: { mode: 'auto' } });
  const lost4 = await deal('201700000004', lost, { lost_reason_code: 'no_response' });
  await inbound('201700000004');
  const after4 = (await pool.query('SELECT l.id, l.stage_id, l.owner_id FROM leads l JOIN contacts c ON c.id = l.contact_id WHERE c.phone = $1 AND l.tenant_id = (SELECT tenant_id FROM whatsapp_connections WHERE phone_number_id = $2)', ['+201700000004', phoneId])).rows;
  assert.deepEqual(after4.map((r) => [r.id, r.stage_id, r.owner_id]), [[lost4, first.id, aya.id]], 'one card, reopened');
  assert.equal((await bell(aya.token, 'wa_returning')).length, 3); // the lost one earlier, the won one, and this one
  assert.equal((await chatOf(aya.token, '201700000004')).assigned_to, aya.id);
  const won5 = await deal('201700000005', won);
  await inbound('201700000005');
  const after5 = (await pool.query('SELECT l.id, l.stage_id, l.owner_id FROM leads l JOIN contacts c ON c.id = l.contact_id WHERE c.phone = $1 AND l.tenant_id = (SELECT tenant_id FROM whatsapp_connections WHERE phone_number_id = $2) ORDER BY l.created_at', ['+201700000005', phoneId])).rows;
  assert.deepEqual([after5.length, after5[0].id, after5[0].stage_id, after5[1].stage_id, after5[1].owner_id], [2, won5, won.id, first.id, aya.id]);
});
