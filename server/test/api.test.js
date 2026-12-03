// End-to-end API test against a real PostgreSQL (DATABASE_URL). Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.JWT_SECRET ||= 'test-secret';
process.env.META_APP_SECRET = 'meta-secret';
process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-me';
process.env.SMTP_HOST = 'test';
process.env.PUBLIC_URL = 'https://crm.test';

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

let platformToken;
const password = 'Passw0rd!123';
const emailOf = (n) => `owner-${n}-${uniq}@example.com`;

const register = (n, extra = {}) => api('POST', '/api/auth/register', {
  body: { company: `Company ${n}`, name: `Owner ${n}`, email: emailOf(n), password, ...extra },
});
const login = (email) => api('POST', '/api/auth/login', { body: { email, password } });
const tenantIdOf = async (n) =>
  (await pool.query('SELECT tenant_id FROM users WHERE lower(email) = $1', [emailOf(n)])).rows[0].tenant_id;

// Register a company, approve it as the platform admin (optionally on a given plan), and sign in.
const signup = async (n, planId) => {
  assert.equal((await register(n)).status, 201);
  const body = { status: 'active', ...(planId !== undefined ? { plan_id: planId } : { plan_id: null }) };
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
  const adminEmail = `super-${uniq}@example.com`;
  await pool.query('INSERT INTO platform_admins (name, email, password_hash) VALUES ($1,$2,$3)',
    ['Super', adminEmail, await bcrypt.hash(password, 4)]);
  platformToken = (await login(adminEmail)).body.token;
  assert.ok(platformToken);
});
after(async () => { server.close(); await pool.end(); });

test('signup creates a company with roles and a pipeline', async () => {
  const token = await signup('a0');
  const me = await api('GET', '/api/auth/me', { token });
  assert.equal(me.body.role, 'Admin');
  const pipeline = await api('GET', '/api/pipeline', { token });
  assert.equal(pipeline.body.stages.length, 6);
  const roles = await api('GET', '/api/roles', { token });
  assert.equal(roles.body.roles.length, 3);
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
