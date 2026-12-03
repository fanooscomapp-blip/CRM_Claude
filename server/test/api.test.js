// End-to-end API test against a real PostgreSQL (DATABASE_URL). Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.JWT_SECRET ||= 'test-secret';
process.env.META_APP_SECRET = 'meta-secret';
process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-me';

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

const signup = async (n) => {
  const r = await api('POST', '/api/auth/register', {
    body: { company: `Company ${n}`, name: `Owner ${n}`, email: `owner-${n}-${uniq}@example.com`, password: 'Passw0rd!123' },
  });
  assert.equal(r.status, 201);
  return r.body.token;
};

before(async () => {
  await migrate();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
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
  const email = `owner-l1-${uniq}@example.com`;
  assert.equal((await api('POST', '/api/auth/login', { body: { email, password: 'Passw0rd!123' } })).status, 200);
  assert.equal((await api('POST', '/api/auth/login', { body: { email, password: 'wrong-password' } })).status, 401);
  assert.equal((await api('GET', '/api/leads')).status, 401);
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
  const created = await api('POST', '/api/users', { token: admin, body: { name: 'Agent', email, password: 'Passw0rd!123', role_id: agentRole } });
  assert.equal(created.status, 201);
  const agent = (await api('POST', '/api/auth/login', { body: { email, password: 'Passw0rd!123' } })).body.token;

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
  assert.equal((await api('GET', `/api/leads/${mine.body.id}/activities`, { token: agent })).body.length, 1);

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
