import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { systemQuery } from '../db/index.js';
import { requirePermission } from '../middleware/auth.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { graph, conversationFor, getMeta, CONV_VISIBLE, waRecipient, numberLimit, OVER_LIMIT, NUMBER_OPEN_TO_ME, previousDeal, reopenDeal } from '../lib/whatsapp.js';
import crypto from 'node:crypto';
import { tenantPlan, assertLeadSlot } from '../lib/limits.js';
import { insertLead } from './crm.js';
import { logEvent } from '../lib/events.js';
import path from 'node:path';
import fs from 'node:fs';
import { downloadMedia, MEDIA_DIR } from '../lib/media.js';

import { getAi, assess } from '../lib/ai.js';
import { channelAvailable } from '../lib/channels.js';
import { validZone } from '../lib/away.js';
import { isDay } from '../lib/period.js';
const router = Router();
const uuid = z.string().uuid();
const scope = (req) => req.scopeIds;
// Limited users see conversations assigned to them or their team, or with a contact whose deal is theirs -
// and, when the company opens deals by hand, the live chats nobody owns yet (see CONV_VISIBLE).
const VISIBLE = CONV_VISIBLE;
const leadMode = async (req) => (await systemQuery('SELECT wa_lead_mode FROM tenants WHERE id = $1', [req.user.tenant_id])).rows[0]?.wa_lead_mode || 'manual';

// A company can run several numbers. With no id, the first (oldest) one: what a single-number company has.
const connection = async (q, id = null) => (await q('SELECT * FROM whatsapp_connections WHERE ($1::uuid IS NULL OR id = $1) ORDER BY created_at, id LIMIT 1', [id])).rows[0];
const requireConnection = async (q, id = null) => {
  const c = await connection(q, id);
  if (!c && id) throw notFound();
  if (!c || !c.token_enc) throw new HttpError(400, 'WhatsApp is not connected');
  return { ...c, token: decrypt(c.token_enc) };
};
// The company's numbers as the screens show them. Whoever manages the integrations sees all of them and who works
// each; everyone else sees the numbers open to them, by name.
const NUMBER = `w.id, w.label, w.mode, w.phone_number_id, w.waba_id, w.display_phone, w.verified_name, w.status, w.sync_status, w.sync_progress,
  w.restricted, w.away, w.created_at, (w.token_enc IS NOT NULL) AS connected`;
const listNumbers = async (q, req) => {
  const limit = await numberLimit(q);
  const all = req.can('integrations.manage');
  const rows = (await q(
    `SELECT ${NUMBER}, ${OVER_LIMIT(limit)} AS over_limit,
            ARRAY(SELECT wu.user_id FROM whatsapp_connection_users wu WHERE wu.connection_id = w.id) AS user_ids
       FROM whatsapp_connections w WHERE ${NUMBER_OPEN_TO_ME('w.id')} ORDER BY w.created_at, w.id`)).rows;
  const total = all ? rows.length : (await q('SELECT count(*)::int AS n FROM whatsapp_connections')).rows[0].n;
  return { limit, total, numbers: all ? rows : rows.map(({ user_ids: _u, waba_id: _w, phone_number_id: _p, ...r }) => r) };
};
// A new number needs a free place within the plan. A number the company already holds can always be connected again.
const assertNumberSlot = async (q, phoneNumberId) => {
  if ((await q('SELECT 1 FROM whatsapp_connections WHERE phone_number_id = $1', [String(phoneNumberId)])).rowCount) return;
  const used = (await q('SELECT count(*)::int AS n FROM whatsapp_connections')).rows[0].n;
  if (used >= await numberLimit(q)) throw new HttpError(402, 'WhatsApp number limit reached for your plan');
};

// ---- Connection. Companies connect with Meta's sign-up; the manual form is switched on per company by the platform. ----
const manualAllowed = async (req) => (await systemQuery('SELECT wa_manual FROM tenants WHERE id = $1', [req.user.tenant_id])).rows[0]?.wa_manual === true;
router.get('/whatsapp/connection', async (req, res) => {
  const { c, list } = await req.db(async (q) => ({ c: await connection(q), list: await listNumbers(q, req) }));
  const plan = req.user.plan;
  res.json({
    numbers: list.numbers, number_limit: list.limit, can_add: list.total < list.limit, // several numbers: the fields below describe the first one
    allowed: !plan?.name || plan.features?.whatsapp === true,
    available: await req.db((q) => channelAvailable(q, 'whatsapp')), // false = not opened to companies yet ("coming soon")
    connected: Boolean(c?.token_enc),
    manual: await manualAllowed(req),
    lead_mode: await leadMode(req), // auto = every new number becomes a deal; manual = someone opens the deal from the chat
    ...(c ? { mode: c.mode, phone_number_id: c.phone_number_id, waba_id: c.waba_id, display_phone: c.display_phone, verified_name: c.verified_name, status: c.status,
      sync_status: c.sync_status, sync_progress: c.sync_progress } : {}),
  });
});

// Connecting is refused while the platform has not opened WhatsApp to companies (a company already connected may reconnect).
const requireOpen = (channel) => async (req, _res, next) => {
  if (!(await req.db((q) => channelAvailable(q, channel)))) throw new HttpError(403, 'This integration is not available yet');
  next();
};

router.put('/whatsapp/connection', requirePermission('integrations.manage'), requireOpen('whatsapp'), async (req, res) => {
  const b = z.object({
    phone_number_id: z.string().trim().regex(/^\d{5,25}$/), waba_id: z.string().trim().regex(/^\d{5,25}$/),
    access_token: z.string().trim().min(20).max(1000),
  }).parse(req.body);
  if (!(await manualAllowed(req))) throw new HttpError(403, 'Manual connection is not enabled for this company');
  // Proves the token really controls this number before anything is saved.
  const info = await graph(`${b.phone_number_id}?fields=display_phone_number,verified_name,platform_type,is_on_biz_app`, { token: b.access_token });
  let tokenEnc;
  try { tokenEnc = encrypt(b.access_token); } catch { throw new HttpError(400, 'ENCRYPTION_KEY is not set on the server'); }
  try {
    await req.db(async (q) => {
      const plan = await tenantPlan(q);
      if (plan.name && plan.features?.whatsapp !== true) throw new HttpError(402, 'WhatsApp is not included in your plan');
      // The same number again refreshes its details; another number is added beside it, if the plan has room.
      const cur = (await q('SELECT id FROM whatsapp_connections WHERE phone_number_id = $1', [b.phone_number_id])).rows[0];
      if (cur) {
        await q(`UPDATE whatsapp_connections SET phone_number_id = $2, waba_id = $3, token_enc = $4, display_phone = $5, verified_name = $6, status = 'connected' WHERE id = $1`,
          [cur.id, b.phone_number_id, b.waba_id, tokenEnc, info.display_phone_number || null, info.verified_name || null]);
      } else {
        await assertNumberSlot(q, b.phone_number_id);
        await q(`INSERT INTO whatsapp_connections (tenant_id, mode, phone_number_id, waba_id, token_enc, display_phone, verified_name, status)
                 VALUES ($1,'cloud_api',$2,$3,$4,$5,$6,'connected')`,
          [req.user.tenant_id, b.phone_number_id, b.waba_id, tokenEnc, info.display_phone_number || null, info.verified_name || null]);
      }
    });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'This WhatsApp number is already connected to another account');
    throw err;
  }
  // Ask Meta to deliver this WhatsApp account's events (incoming messages, receipts) to our app's webhook.
  // Without this subscription the connection looks fine but nothing ever arrives.
  let subscribed = true; let subscribeError = null;
  try { await graph(`${b.waba_id}/subscribed_apps`, { token: b.access_token, method: 'POST' }); }
  catch (err) { subscribed = false; subscribeError = err.message; console.warn('whatsapp: subscribing the app to the WABA failed:', err.message); }
  // A number that was only added and verified at Meta is still "Offline": it cannot send or receive until it is
  // registered for the Cloud API. Do that here, as the Meta sign-in window flow does. A number that is already
  // registered, or that runs on the WhatsApp Business app, is left as it is.
  let registered = null; let registerError = null;
  const needsRegister = Boolean(info.platform_type) && !['CLOUD_API', 'ON_PREMISE'].includes(info.platform_type) && info.is_on_biz_app !== true;
  console.log(`whatsapp manual: number ${b.phone_number_id} platform_type=${info.platform_type ?? '(none)'} on_biz_app=${info.is_on_biz_app ?? '(none)'} -> ${needsRegister ? 'registering' : 'not registering'}`);
  if (needsRegister) {
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    try {
      await graph(`${b.phone_number_id}/register`, { token: b.access_token, method: 'POST', body: { messaging_product: 'whatsapp', pin } });
      await req.db((q) => q('UPDATE whatsapp_connections SET pin_enc = $2 WHERE phone_number_id = $1', [b.phone_number_id, encrypt(pin)]));
      registered = true;
    } catch (err) { registered = false; registerError = err.message; console.warn('whatsapp: registering the number failed:', err.message); }
  }
  res.json({ ok: true, display_phone: info.display_phone_number || null, subscribed, subscribe_error: subscribeError, registered, register_error: registerError });
});

// What the browser needs to open Meta's Embedded Signup window (public identifiers only).
router.get('/whatsapp/signup-config', requirePermission('integrations.manage'), async (_req, res) => {
  const meta = await getMeta();
  res.json({ ready: Boolean(meta.appId && meta.configId && meta.appSecret), app_id: meta.appId, config_id: meta.configId, graph_version: meta.graphVersion });
});

// Finishes Embedded Signup: the browser hands over the one-time code and the ids Meta reported.
// Works for both a plain Cloud API number and a WhatsApp Business app number (coexistence).
// Every refusal of a signup is written to the server log with its reason, so a failed connection can be diagnosed.
router.use('/whatsapp/embedded-signup', (req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => { if (res.statusCode >= 400) console.warn(`whatsapp signup failed (${res.statusCode}): ${body?.error || ''} ${body?.details ? JSON.stringify(body.details) : ''}`); return json(body); };
  next();
});

router.post('/whatsapp/embedded-signup', requirePermission('integrations.manage'), requireOpen('whatsapp'), async (req, res) => {
  const b = z.object({
    code: z.string().min(10).max(2000),
    waba_id: z.string().regex(/^\d{5,25}$/).optional(), // normally reported by Meta's window; looked up from the token when it is not
    phone_number_id: z.string().regex(/^\d{5,25}$/).optional(),
    business_id: z.string().regex(/^\d{5,25}$/).optional(),
    coexistence: z.boolean().default(false),
    page_url: z.string().url().max(500).optional(), // where the sign-in window was opened from
    redirect_uri: z.string().url().max(300).refine((v) => new URL(v).pathname === '/connect/whatsapp' && !new URL(v).search, 'Unexpected return address').optional(), // the full-page flow: the exact address Meta returned to
  }).parse(req.body);
  const meta = await getMeta();
  if (!meta.appId || !meta.appSecret) throw new HttpError(400, 'The Meta app is not configured');
  await req.db(async (q) => {
    const plan = await tenantPlan(q);
    if (plan.name && plan.features?.whatsapp !== true) throw new HttpError(402, 'WhatsApp is not included in your plan');
  });

  // 1. Swap the short-lived code for this business's own access token.
  // A code issued through Meta's JavaScript SDK is tied to a redirect address the SDK chose and does not report.
  // Meta's guide shows the exchange without one, but in practice it is sometimes refused (error 100 / 36008),
  // so the usual forms are tried in turn. Only that specific refusal moves on to the next form.
  // The full-page flow knows its return address exactly, so nothing is guessed there.
  const candidates = b.redirect_uri ? [b.redirect_uri] : [undefined, ''];
  if (b.page_url && !b.redirect_uri) {
    const u = new URL(b.page_url);
    for (const c of [`${u.origin}${u.pathname}`, `${u.origin}/`, u.origin]) if (!candidates.includes(c)) candidates.push(c);
  }
  let exchanged = null; let lastError = null;
  for (const redirect of candidates) {
    const qs = new URLSearchParams({ client_id: meta.appId, client_secret: meta.appSecret, code: b.code });
    if (redirect !== undefined) qs.set('redirect_uri', redirect);
    try {
      exchanged = await graph(`oauth/access_token?${qs}`, { token: '' });
      console.log(`whatsapp signup: code accepted with redirect_uri ${redirect === undefined ? '(none)' : JSON.stringify(redirect)}`);
      break;
    } catch (err) {
      lastError = err;
      if (Number(err.graph?.error_subcode) !== 36008) break;
    }
  }
  if (!exchanged) throw lastError;
  const token = exchanged.access_token;
  if (!token) throw new HttpError(400, 'WhatsApp: no access token was returned');

  // If the browser never received the account id from Meta's window, read it from the token itself:
  // the token lists the WhatsApp accounts it was granted.
  let shared = b.waba_id ? [b.waba_id] : [];
  if (!b.waba_id) {
    const dbg = await graph(`debug_token?input_token=${encodeURIComponent(token)}`, { token: `${meta.appId}|${meta.appSecret}` });
    const scopes = dbg.data?.granular_scopes || [];
    let ids = scopes.filter((x) => x.scope.startsWith('whatsapp_business')).flatMap((x) => x.target_ids || []);
    // Meta has stopped listing the shared account in the token for many apps. Try the business portfolios the
    // token can see, and take an account only when there is no doubt which one (exactly one).
    if (!ids.length) {
      const businesses = new Set(scopes.filter((x) => x.scope === 'business_management').flatMap((x) => x.target_ids || []));
      try { for (const x of (await graph('me/businesses?fields=id&limit=50', { token })).data || []) businesses.add(x.id); } catch (err) { console.warn(`whatsapp signup: businesses lookup refused: ${err.message}`); }
      const found = new Set();
      for (const biz of [...businesses].slice(0, 10)) {
        for (const edge of ['owned_whatsapp_business_accounts', 'client_whatsapp_business_accounts']) {
          try { for (const x of (await graph(`${biz}/${edge}?fields=id&limit=50`, { token })).data || []) found.add(String(x.id)); } catch { /* this token may not read that list */ }
        }
      }
      console.warn(`whatsapp signup: token lists no account; ${businesses.size} portfolio(s) visible, ${found.size} WhatsApp account(s) found`);
      if (found.size === 1) ids = [...found];
    }
    if (!ids.length) {
      // Say what the token does carry, so the Meta-side cause (login configuration vs. no account chosen) is visible in the log.
      console.warn(`whatsapp signup: token type ${dbg.data?.type || '?'}, scopes ${JSON.stringify(dbg.data?.scopes || [])}, granular ${JSON.stringify(scopes.map((x) => `${x.scope}:${(x.target_ids || []).length}`))}`);
      const hasWa = (dbg.data?.scopes || []).some((x) => x.startsWith('whatsapp_business'));
      throw new HttpError(400, hasWa ? 'WhatsApp: the sign-in finished without sharing a WhatsApp account' : 'WhatsApp: the Meta login configuration did not grant WhatsApp permissions');
    }
    shared = ids.map(String);
    console.log(`whatsapp signup: account id taken from the token (${ids.length} shared)`);
  }

  // 2. Which number? The coexistence flow reports only the account, which holds exactly one number.
  // A sign-in can share several accounts (the ones connected before stay shared), so the first one is not
  // necessarily the one just added: a number nobody has connected yet comes first, then one this company
  // already has (its token is refreshed), and a number that belongs to another company is refused.
  let phoneId = b.phone_number_id;
  if (!phoneId || !b.waba_id) {
    const found = []; let empty = 0;
    for (const waba of shared.slice(0, 20)) {
      const list = (await graph(`${waba}/phone_numbers?fields=id,display_phone_number,verified_name`, { token })).data || [];
      if (!list.length) empty += 1;
      for (const x of list) found.push({ waba, id: String(x.id) });
    }
    const pool = phoneId ? found.filter((x) => x.id === phoneId) : found;
    if (!pool.length) throw new HttpError(400, 'WhatsApp: this account has no phone number');
    const owners = new Map((await systemQuery('SELECT phone_number_id, tenant_id FROM whatsapp_connections WHERE phone_number_id = ANY($1)', [pool.map((x) => x.id)])).rows.map((r) => [r.phone_number_id, r.tenant_id]));
    const rank = (x) => (!owners.has(x.id) ? 0 : owners.get(x.id) === req.user.tenant_id ? 1 : 2);
    const pick = [...pool].sort((a, c) => rank(a) - rank(c))[0];
    if (shared.length > 1) console.log(`whatsapp signup: ${found.length} number(s) in ${shared.length} shared account(s), ${empty} without a number; chose ${pick.id} (${['new', 'already ours', 'another company'][rank(pick)]})`);
    if (rank(pick) === 2) {
      // Nothing new to connect. If one of the shared accounts is empty, that is the one just created: its number was never added.
      if (empty) throw new HttpError(400, 'WhatsApp: the new WhatsApp account has no phone number yet. Add the number in Meta, then connect again');
      throw new HttpError(409, 'This WhatsApp number is already connected to another account');
    }
    if (rank(pick) === 1 && empty && !phoneId && shared.length > 1) throw new HttpError(400, 'WhatsApp: the new WhatsApp account has no phone number yet. Add the number in Meta, then connect again');
    phoneId = pick.id; b.waba_id = pick.waba;
  }
  // No room for another number: say so before anything is registered or subscribed at Meta.
  await req.db((q) => assertNumberSlot(q, phoneId));
  const info = await graph(`${phoneId}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`, { token });
  const coexistence = b.coexistence || info.is_on_biz_app === true;
  console.log(`whatsapp signup: tenant ${req.user.tenant_id} number ${phoneId} coexistence=${coexistence}`);

  // 3. Route this account's events to our webhook.
  await graph(`${b.waba_id}/subscribed_apps`, { token, method: 'POST' });

  // 4. A plain Cloud API number must be registered; an app number already is, and must not be registered again.
  let pinEnc = null;
  if (!coexistence) {
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await graph(`${phoneId}/register`, { token, method: 'POST', body: { messaging_product: 'whatsapp', pin } });
    pinEnc = encrypt(pin);
  }

  let connId;
  try {
    connId = await req.db(async (q) => {
      const cur = (await q('SELECT id FROM whatsapp_connections WHERE phone_number_id = $1', [String(phoneId)])).rows[0];
      if (!cur) await assertNumberSlot(q, phoneId);
      const vals = [coexistence ? 'coexistence' : 'cloud_api', phoneId, b.waba_id, encrypt(token), info.display_phone_number || null, info.verified_name || null, b.business_id || null, pinEnc, coexistence ? 'requested' : null];
      if (cur) {
        await q(`UPDATE whatsapp_connections SET mode = $2, phone_number_id = $3, waba_id = $4, token_enc = $5, display_phone = $6, verified_name = $7,
                        business_id = $8, pin_enc = $9, sync_status = $10, sync_progress = NULL, status = 'connected', connected_at = now() WHERE id = $1`, [cur.id, ...vals]);
        return cur.id;
      }
      return (await q(`INSERT INTO whatsapp_connections (tenant_id, mode, phone_number_id, waba_id, token_enc, display_phone, verified_name, business_id, pin_enc, sync_status, status, connected_at)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'connected', now()) RETURNING id`, [req.user.tenant_id, ...vals])).rows[0].id;
    });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'This WhatsApp number is already connected to another account');
    throw err;
  }

  // 5. Coexistence: ask the app for its contacts and chat history. Meta allows each request once, within 24 hours.
  let syncError = null;
  if (coexistence) {
    try {
      await graph(`${phoneId}/smb_app_data`, { token, method: 'POST', body: { messaging_product: 'whatsapp', sync_type: 'smb_app_state_sync' } });
      await graph(`${phoneId}/smb_app_data`, { token, method: 'POST', body: { messaging_product: 'whatsapp', sync_type: 'history' } });
    } catch (err) {
      syncError = err.message;
      await req.db((q) => q("UPDATE whatsapp_connections SET sync_status = 'failed' WHERE id = $1", [connId]));
    }
  }
  res.json({ ok: true, mode: coexistence ? 'coexistence' : 'cloud_api', display_phone: info.display_phone_number || null, sync_error: syncError });
});

// Disconnect one number (its chats go with it). Without an id this is the company's only number.
const disconnect = async (req, res) => {
  const id = uuid.optional().parse(req.params.id || req.query.id);
  await req.db(async (q) => {
    if (!id && (await q('SELECT count(*)::int AS n FROM whatsapp_connections')).rows[0].n > 1) throw new HttpError(400, 'Choose which number to disconnect');
    const r = await q('DELETE FROM whatsapp_connections WHERE ($1::uuid IS NULL OR id = $1)', [id || null]);
    if (id && !r.rowCount) throw notFound();
  });
  res.status(204).end();
};
router.delete('/whatsapp/connection', requirePermission('integrations.manage'), disconnect);
router.delete('/whatsapp/numbers/:id', requirePermission('integrations.manage'), disconnect);

// The reply outside working hours of one number: its own days, hours, time zone, holidays, waiting time and message.
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const AWAY = z.object({
  enabled: z.boolean(),
  days: z.array(z.number().int().min(0).max(6)).max(7).transform((v) => [...new Set(v)].sort()),
  from: HHMM, to: HHMM,
  tz: z.string().max(60).refine(validZone, 'Unknown time zone'),
  holidays: z.array(z.string().refine(isDay, 'Invalid date')).max(100).default([]).transform((v) => [...new Set(v)].sort()),
  delay: z.number().int().min(0).max(120).default(0),
  message: z.string().trim().max(1000).default(''),
}).refine((v) => v.from < v.to, 'Working hours must end after they start')
  .refine((v) => !v.enabled || v.message.length > 0, 'Write the message to send outside working hours');

// A number's own name, and who works it: everyone, or chosen employees.
router.patch('/whatsapp/numbers/:id', requirePermission('integrations.manage'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({
    label: z.string().trim().max(60).nullable().optional(),
    restricted: z.boolean().optional(),
    user_ids: z.array(uuid).max(500).optional(),
    away: AWAY.optional(),
  }).parse(req.body);
  const out = await req.db(async (q) => {
    const cur = (await q('SELECT id FROM whatsapp_connections WHERE id = $1', [id])).rows[0];
    if (!cur) throw notFound();
    if (b.away) {
      await q('UPDATE whatsapp_connections SET away = $2 WHERE id = $1', [id, JSON.stringify(b.away)]);
      // Switched off: replies still waiting for this number are dropped.
      if (!b.away.enabled) await q('UPDATE conversations SET away_due_at = NULL WHERE connection_id = $1 AND away_due_at IS NOT NULL', [id]);
    }
    if (b.label !== undefined || b.restricted !== undefined) {
      await q('UPDATE whatsapp_connections SET label = CASE WHEN $2::boolean THEN $3 ELSE label END, restricted = COALESCE($4, restricted) WHERE id = $1',
        [id, b.label !== undefined, b.label || null, b.restricted ?? null]);
    }
    if (b.user_ids) {
      await q('DELETE FROM whatsapp_connection_users WHERE connection_id = $1', [id]);
      // only real, active people of this company
      await q(`INSERT INTO whatsapp_connection_users (tenant_id, connection_id, user_id)
               SELECT $1, $2, u.id FROM users u WHERE u.id = ANY($3::uuid[]) AND u.is_active`, [req.user.tenant_id, id, b.user_ids]);
    }
    return (await listNumbers(q, req)).numbers.find((n) => n.id === id);
  });
  res.json(out);
});

// ---- Templates (live from Meta) ----
router.get('/whatsapp/templates', async (req, res) => {
  const numberId = uuid.optional().parse(req.query.number_id); // templates belong to the number's WhatsApp account
  const c = await req.db((q) => requireConnection(q, numberId || null));
  const data = await graph(`${c.waba_id}/message_templates?fields=name,language,status,category,components&limit=200`, { token: c.token });
  res.json((data.data || []).map((tpl) => ({
    name: tpl.name, language: tpl.language, status: tpl.status, category: tpl.category,
    body: tpl.components?.find((x) => x.type === 'BODY')?.text || '',
  })));
});

router.post('/whatsapp/templates', requirePermission('integrations.manage'), async (req, res) => {
  const b = z.object({
    name: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, 'Template name: lowercase letters, digits and _ only'),
    language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/),
    category: z.enum(['MARKETING', 'UTILITY']),
    body: z.string().trim().min(1).max(1024),
    examples: z.array(z.string().trim().max(200)).max(20).default([]), // a sample value for {{1}}, {{2}}...: Meta asks for one each
    number_id: uuid.optional(),
  }).parse(req.body);
  // Variables are numbered from 1 with none skipped, and Meta refuses a template whose variables have no sample values.
  const used = [...new Set([...b.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((x, y) => x - y);
  if (used.some((n, i) => n !== i + 1)) throw new HttpError(400, 'Number the variables in order: {{1}}, {{2}}, {{3}}');
  const samples = b.examples.slice(0, used.length);
  if (used.length && (samples.length < used.length || samples.some((v) => !v))) throw new HttpError(400, 'Give an example for each variable');
  const c = await req.db((q) => requireConnection(q, b.number_id || null));
  const out = await graph(`${c.waba_id}/message_templates`, { token: c.token, method: 'POST',
    body: { name: b.name, language: b.language, category: b.category, components: [{ type: 'BODY', text: b.body, ...(used.length ? { example: { body_text: [samples] } } : {}) }] } });
  res.status(201).json({ id: out.id, status: out.status });
});

// ---- Conversations ----
router.get('/conversations', async (req, res) => {
  const search = z.string().trim().max(80).optional().parse(req.query.q);
  // view: all (default, without ignored numbers) | nodeal (waiting for someone to decide) | ignored
  const view = z.enum(['all', 'nodeal', 'ignored']).default('all').parse(req.query.view);
  const numberId = uuid.optional().catch(undefined).parse(req.query.number_id);
  const { rows } = await req.db((q) => q(
    `SELECT cv.id, cv.contact_id, cv.assigned_to, cv.last_message_at, cv.last_inbound_at, cv.last_preview, cv.unread, cv.ai_rating, cv.connection_id AS number_id,
            c.name AS contact_name, c.phone, c.wa_username, c.wa_ignored AS ignored, cv.live, u.name AS assignee_name,
            EXISTS (SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = cv.contact_id AND s.kind = 'open') AS has_deal,
            (SELECT s.kind FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = cv.contact_id AND s.kind <> 'open'
              ORDER BY COALESCE(l.closed_at, l.stage_changed_at) DESC LIMIT 1) AS last_closed
       FROM conversations cv JOIN contacts c ON c.id = cv.contact_id LEFT JOIN users u ON u.id = cv.assigned_to
      WHERE ${VISIBLE} AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%' OR c.phone ILIKE '%' || $2 || '%' OR c.wa_username ILIKE '%' || ltrim($2, '@') || '%')
        AND c.wa_ignored = ($3 = 'ignored')
        AND ($3 <> 'nodeal' OR (cv.live AND NOT EXISTS (SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = cv.contact_id AND s.kind = 'open')))
        AND ($4::uuid IS NULL OR cv.connection_id = $4)
      ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 300`, [scope(req), search || null, view, numberId || null]));
  res.json(rows);
});

// How many "not a customer" chats have written again since they were last opened: the number on that tab.
router.get('/conversations/counts', async (req, res) => {
  const r = (await req.db((q) => q(
    `SELECT count(*)::int AS ignored_new FROM conversations cv JOIN contacts c ON c.id = cv.contact_id
      WHERE ${VISIBLE} AND c.wa_ignored AND cv.unread > 0`, [scope(req)]))).rows[0];
  res.json(r);
});

// Open (or start) the conversation with a contact, e.g. from the contact or deal screen.
// The WhatsApp conversation of one contact, if there is one: lets a deal card show its chat without leaving the card.
router.get('/conversations/by-contact/:contactId', async (req, res) => {
  const contactId = uuid.parse(req.params.contactId);
  const out = await req.db(async (q) => ({
    connected: Boolean(await connection(q)),
    // the numbers a new chat can start from (more than one: the screen asks which)
    numbers: (await listNumbers(q, req)).numbers.filter((n) => n.connected && !n.over_limit).map((n) => ({ id: n.id, label: n.label, display_phone: n.display_phone })),
    conversation: (await q(
      `SELECT cv.id, cv.contact_id, cv.assigned_to, cv.unread, cv.last_message_at, cv.connection_id AS number_id, c.name AS contact_name, c.phone, c.wa_username
         FROM conversations cv JOIN contacts c ON c.id = cv.contact_id
        WHERE cv.contact_id = $2 AND ${VISIBLE} ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1`, [scope(req), contactId])).rows[0] || null,
  }));
  res.json(out);
});

router.post('/conversations', async (req, res) => {
  const { contact_id, number_id } = z.object({ contact_id: uuid, number_id: uuid.optional() }).parse(req.body);
  const id = await req.db(async (q) => {
    await requireConnection(q);
    const contact = (await q('SELECT id, phone FROM contacts WHERE id = $1', [contact_id])).rows[0];
    if (!contact) throw notFound();
    if (!contact.phone) throw new HttpError(400, 'This contact has no phone number');
    // Which number the chat runs on: the one asked for, else the one this person already talks to them on, else the
    // only number open to this person. With several and nothing to go by, the screen has to ask.
    const mine = (await listNumbers(q, req)).numbers.filter((n) => n.connected);
    let conn = number_id ? mine.find((n) => n.id === number_id) : null;
    if (number_id && !conn) throw notFound();
    if (!conn) {
      const had = (await q(`SELECT cv.connection_id FROM conversations cv WHERE cv.contact_id = $2 AND ${VISIBLE} ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1`, [scope(req), contact.id])).rows[0];
      conn = had ? { id: had.connection_id } : mine.length === 1 ? mine[0] : null;
    }
    if (!conn) throw new HttpError(mine.length ? 400 : 403, mine.length ? 'Choose which number to send from' : 'No WhatsApp number is open to you');
    return conversationFor(q, req.user.tenant_id, conn.id, contact.id);
  });
  res.status(201).json({ id });
});

const visibleConversation = async (q, req, id) => {
  const row = (await q(
    `SELECT cv.id, cv.connection_id, cv.last_inbound_at, cv.contact_id, cv.assigned_to, cv.ai_rating, cv.ai_summary, cv.ai_next_step, cv.ai_evaluated_at, c.phone, c.wa_user_id, c.wa_username, c.name AS contact_name, c.wa_ignored FROM conversations cv JOIN contacts c ON c.id = cv.contact_id
      WHERE cv.id = $2 AND ${VISIBLE}`, [scope(req), id])).rows[0];
  if (!row) throw notFound();
  return row;
};

router.get('/conversations/:id/messages', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const data = await req.db(async (q) => {
    const cv = await visibleConversation(q, req, id);
    const messages = (await q(
      `SELECT m.id, m.direction, m.source, m.type, m.body, m.status, m.error, m.created_at, m.auto, u.name AS sent_by_name,
              (m.media_id IS NOT NULL) AS has_media, m.media_mime, m.media_name
         FROM messages m LEFT JOIN users u ON u.id = m.sent_by WHERE m.conversation_id = $1 ORDER BY m.created_at DESC LIMIT 300`, [id])).rows.reverse();
    // Opening the chat settles it for the whole team: the unread count goes, everyone's alert for this chat
    // is marked read, and whoever opened the waiting messages first is written down with the time.
    const waiting = (await q('UPDATE conversations cv SET unread = 0 FROM conversations old WHERE cv.id = $1 AND old.id = cv.id AND old.unread > 0 RETURNING old.unread', [id])).rows[0];
    if (waiting) await q('INSERT INTO conversation_opens (tenant_id, conversation_id, user_id, unread) VALUES ($1,$2,$3,$4)', [req.user.tenant_id, id, req.user.id, waiting.unread]);
    await q('UPDATE notifications SET read_at = now() WHERE conversation_id = $1 AND read_at IS NULL', [id]);
    const opens = (await q(
      `SELECT o.id, o.opened_at, o.unread, u.name AS user_name FROM conversation_opens o LEFT JOIN users u ON u.id = o.user_id
        WHERE o.conversation_id = $1 ORDER BY o.opened_at DESC LIMIT 100`, [id])).rows.reverse();
    const deals = (await q(
      `SELECT l.id, l.name AS title, s.name AS stage_name, s.kind AS stage_kind FROM leads l JOIN stages s ON s.id = l.stage_id
        WHERE l.contact_id = $1 AND ($2::uuid[] IS NULL OR l.owner_id = ANY($2)) ORDER BY l.updated_at DESC LIMIT 5`, [cv.contact_id, scope(req)])).rows;
    const aiCfg = await getAi(q);
    // Free-form replies are only allowed within 24 hours of the customer's last message.
    const windowOpen = Boolean(cv.last_inbound_at) && Date.now() - new Date(cv.last_inbound_at).getTime() < 24 * 3600e3;
    // A deal can be opened from the chat when this person has no open one - whoever owns it, seen or not.
    const hasOpen = (await q(`SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = $1 AND s.kind = 'open' LIMIT 1`, [cv.contact_id])).rowCount > 0;
    // A returning customer: no open deal, and a closed one before. Shown with the chat so nobody treats them as new.
    const prev = hasOpen ? null : await previousDeal(q, cv.contact_id);
    const previous = prev && { id: prev.id, title: prev.title, stage_name: prev.stage_name, stage_kind: prev.stage_kind, closed_at: prev.closed_at,
      lost_reason_code: prev.lost_reason_code, lost_reason: prev.lost_reason, owner_name: prev.owner_name };
    // The number this chat runs on. One beyond the plan's limit still receives, but nothing can be sent from it.
    const limit = await numberLimit(q);
    const number = (await q(`SELECT w.id, w.label, w.display_phone, ${OVER_LIMIT(limit)} AS over_limit FROM whatsapp_connections w WHERE w.id = $1`, [cv.connection_id])).rows[0] || null;
    return { messages, number, window_open: windowOpen, window_ends_at: cv.last_inbound_at ? new Date(new Date(cv.last_inbound_at).getTime() + 24 * 3600e3) : null, deals,
      ignored: cv.wa_ignored, can_open_deal: !hasOpen && !cv.wa_ignored, previous, opens,
      ai: { on: aiCfg.allowed && aiCfg.enabled && Boolean(aiCfg.key_enc), rating: cv.ai_rating, summary: cv.ai_summary, next_step: cv.ai_next_step, evaluated_at: cv.ai_evaluated_at } };
  });
  res.json(data);
});

// AI assistant: drafts the next reply and assesses the customer. The draft goes back to the agent; nothing is sent.
router.post('/conversations/:id/ai', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { lang } = z.object({ lang: z.enum(['ar', 'en']).default('ar') }).parse(req.body || {});
  const ctx = await req.db(async (q) => {
    const cv = await visibleConversation(q, req, id);
    const messages = (await q('SELECT direction, type, body FROM messages WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 40', [id])).rows.reverse();
    return { cv, messages, ai: await getAi(q) };
  });
  // The model call runs outside the database transaction.
  const out = await assess({ ai: ctx.ai, company: req.user.tenant_name || '', contactName: ctx.cv.contact_name, messages: ctx.messages, lang });
  await req.db((q) => q('UPDATE conversations SET ai_rating = $2, ai_summary = $3, ai_next_step = $4, ai_evaluated_at = now() WHERE id = $1', [id, out.rating, out.summary || null, out.next_step || null]));
  res.json(out);
});

// Open a deal from a chat: the person who decides it is a real customer owns it (a manager may hand it to
// someone else), and chooses the stage it starts in - the first one unless they say otherwise.
router.post('/conversations/:id/lead', requirePermission('leads.create'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({ name: z.string().trim().min(1).max(160).optional(), stage_id: uuid.optional(), owner_id: uuid.optional() }).parse(req.body || {});
  const owner = b.owner_id && req.can('leads.assign') ? b.owner_id : req.user.id;
  req.assertAssignable(owner);
  try {
    const leadId = await req.db(async (q) => {
      const cv = await visibleConversation(q, req, id);
      // One at a time per person: two people pressing the button together must not make two cards.
      await q('SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE', [cv.contact_id]);
      const open = await q(`SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = $1 AND s.kind = 'open' LIMIT 1`, [cv.contact_id]);
      if (open.rowCount) throw new HttpError(409, 'This person already has an open deal');
      await assertLeadSlot(q);
      const lead = await insertLead(q, req, cv.contact_id, cv.contact_name, { title: b.name, source: 'whatsapp', stage_id: b.stage_id }, owner);
      await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1', [id, owner]);
      if (cv.wa_ignored) await q('UPDATE contacts SET wa_ignored = false WHERE id = $1', [cv.contact_id]);
      return lead;
    });
    res.status(201).json({ lead_id: leadId });
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown stage or owner');
    throw err;
  }
});

// "Not a customer": a supplier, a colleague, a wrong number. The number never opens a deal again and its
// chat leaves the list (it stays under "Ignored", where it can be brought back). Its messages are still stored.
router.post('/conversations/:id/ignore', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { ignored } = z.object({ ignored: z.boolean() }).parse(req.body);
  await req.db(async (q) => {
    const cv = await visibleConversation(q, req, id);
    await q('UPDATE contacts SET wa_ignored = $2 WHERE id = $1', [cv.contact_id, ignored]);
    if (ignored) await q('UPDATE conversations SET unread = 0 WHERE contact_id = $1', [cv.contact_id]);
  });
  res.json({ id, ignored });
});

// A returning customer's lost deal is put back to work from the chat: same card, same history, first open stage.
// It stays with whoever had it (or goes to the person reopening it, when that owner has left), and so does the chat.
router.post('/conversations/:id/reopen-deal', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const out = await req.db(async (q) => {
    const cv = await visibleConversation(q, req, id);
    const prev = await previousDeal(q, cv.contact_id);
    if (!prev || prev.stage_kind !== 'lost') throw new HttpError(409, 'There is no lost deal to reopen');
    const owner = prev.owner_active ? prev.owner_id : req.user.id;
    if (!await reopenDeal(q, req.user.tenant_id, prev, owner, req.user.id)) throw new HttpError(409, 'There is no lost deal to reopen');
    await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1', [id, owner]);
    if (owner !== req.user.id) await q(`INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, conversation_id) VALUES ($1,$2,'wa_returning',$3,$4,$5)`, [req.user.tenant_id, owner, prev.title, prev.id, id]);
    return { lead_id: prev.id, owner_id: owner };
  });
  res.json(out);
});

// Delete a whole chat from the CRM: its messages, the pictures and files kept for it, its alerts. For spam and
// offensive content. The customer's own phone is not touched (WhatsApp offers no way to), and the contact, deals and
// customer record stay. If the number writes again, a new empty chat starts.
router.delete('/conversations/:id', requirePermission('leads.delete'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const gone = await req.db(async (q) => {
    const cv = await visibleConversation(q, req, id);
    const who = (await q('SELECT name, phone FROM contacts WHERE id = $1', [cv.contact_id])).rows[0] || {};
    const msgs = (await q('SELECT media_path FROM messages WHERE conversation_id = $1', [id])).rows;
    await q('DELETE FROM conversations WHERE id = $1', [id]);
    return { who, messages: msgs.length, files: msgs.map((m) => m.media_path).filter(Boolean) };
  });
  // The files go only after the rows are gone for good; a file that is already missing is not an error.
  let removed = 0;
  for (const rel of gone.files) {
    const file = path.resolve(MEDIA_DIR, rel);
    if (!file.startsWith(path.resolve(MEDIA_DIR) + path.sep)) continue;
    try { await fs.promises.unlink(file); removed += 1; } catch (err) { if (err.code !== 'ENOENT') console.warn(`chat delete: could not remove ${rel}: ${err.message}`); }
  }
  await logEvent(req.user.tenant_id, 'conversation_deleted', { user: req.user, detail: { contact: gone.who.name || null, phone: gone.who.phone || null, messages: gone.messages, files: removed }, ip: req.ip });
  res.json({ id, deleted: true, messages: gone.messages, files: removed });
});

// ---- Who opens the deal: the system (every new number) or a person (from the chat) ----
router.put('/whatsapp/lead-mode', requirePermission('integrations.manage'), async (req, res) => {
  const { mode } = z.object({ mode: z.enum(['auto', 'manual']) }).parse(req.body);
  await systemQuery('UPDATE tenants SET wa_lead_mode = $2 WHERE id = $1', [req.user.tenant_id, mode]);
  await logEvent(req.user.tenant_id, 'wa_lead_mode', { user: req.user, detail: { mode }, ip: req.ip });
  res.json({ lead_mode: mode });
});

// ---- Clearing the cards that piled up ----
// WhatsApp deals nobody ever worked on: still where they landed, older than the chosen number of days, with no
// note, call, task, quote, contract or sent material, never edited, and no reply to the customer from a person.
// The chats themselves stay, and go back to being nobody's so the team sees them again.
const UNTOUCHED = `
  l.source = 'whatsapp' AND s.kind = 'open' AND l.created_at < now() - make_interval(days => $1)
  AND l.value = 0 AND l.updated_at < l.created_at + interval '1 minute'
  AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.lead_id = l.id AND a.type <> 'created')
  AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.lead_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM quotes qt WHERE qt.lead_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM contracts ct WHERE ct.lead_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM library_shares ls WHERE ls.lead_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM messages m JOIN conversations cv ON cv.id = m.conversation_id
                   WHERE cv.contact_id = l.contact_id AND m.direction = 'out' AND NOT m.auto AND m.created_at >= l.created_at)`; // the automatic out-of-hours reply is not a person answering
const cleanupDays = z.coerce.number().int().min(2).max(365);

router.get('/whatsapp/cleanup', requirePermission('integrations.manage'), async (req, res) => {
  const days = cleanupDays.parse(req.query.days ?? 2);
  const n = (await req.db((q) => q(`SELECT count(*)::int AS n FROM leads l JOIN stages s ON s.id = l.stage_id WHERE ${UNTOUCHED}`, [days]))).rows[0].n;
  res.json({ days, count: n });
});

router.post('/whatsapp/cleanup', requirePermission('integrations.manage'), async (req, res) => {
  const { days } = z.object({ days: cleanupDays }).parse(req.body);
  const deleted = await req.db(async (q) => {
    const gone = (await q(`DELETE FROM leads WHERE id IN (SELECT l.id FROM leads l JOIN stages s ON s.id = l.stage_id WHERE ${UNTOUCHED}) RETURNING contact_id`, [days])).rows;
    if (gone.length) {
      await q(`UPDATE conversations cv SET assigned_to = NULL WHERE cv.contact_id = ANY($1::uuid[])
                 AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = cv.contact_id)`, [gone.map((r) => r.contact_id)]);
    }
    return gone.length;
  });
  await logEvent(req.user.tenant_id, 'wa_cleanup', { user: req.user, detail: { days, deleted }, ip: req.ip });
  res.json({ days, deleted });
});

router.patch('/conversations/:id', requirePermission('leads.assign'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { assigned_to } = z.object({ assigned_to: uuid.nullable() }).parse(req.body);
  req.assertAssignable(assigned_to);
  try {
    await req.db(async (q) => { await visibleConversation(q, req, id); await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1', [id, assigned_to]); });
    res.json({ id });
  } catch (err) {
    if (err.code === '23503') throw new HttpError(400, 'Unknown user or lead');
    throw err;
  }
});

// Send a text (inside the 24-hour window) or an approved template (any time).
router.post('/conversations/:id/messages', requirePermission('leads.edit'), async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({
    text: z.string().trim().min(1).max(4096).optional(),
    template: z.object({ name: z.string().min(1).max(512), language: z.string().min(2).max(10), body: z.string().max(1024).optional(), params: z.array(z.string().max(500)).max(20).default([]) }).optional(),
  }).refine((v) => Boolean(v.text) !== Boolean(v.template), 'Send either text or a template').parse(req.body);

  // The reply leaves from the number the customer wrote to, never from another of the company's numbers.
  const { conn, cv } = await req.db(async (q) => {
    const conv = await visibleConversation(q, req, id);
    const c = await requireConnection(q, conv.connection_id);
    const over = (await q(`SELECT ${OVER_LIMIT(await numberLimit(q))} AS over FROM whatsapp_connections w WHERE w.id = $1`, [c.id])).rows[0]?.over;
    if (over) throw new HttpError(402, 'This number is beyond your plan: it receives messages, but sending from it is paused');
    return { conn: c, cv: conv };
  });
  const address = waRecipient(cv); // the phone, or the WhatsApp ID of someone who keeps their number hidden
  if (!address) throw new HttpError(400, 'This contact has no phone number');
  const windowOpen = Boolean(cv.last_inbound_at) && Date.now() - new Date(cv.last_inbound_at).getTime() < 24 * 3600e3;
  if (b.text && !windowOpen) throw new HttpError(400, 'Outside the 24-hour window: send a template');

  const payload = b.text
    ? { messaging_product: 'whatsapp', ...address, type: 'text', text: { body: b.text } }
    : { messaging_product: 'whatsapp', ...address, type: 'template', template: {
      name: b.template.name, language: { code: b.template.language },
      ...(b.template.params.length ? { components: [{ type: 'body', parameters: b.template.params.map((p) => ({ type: 'text', text: p })) }] } : {}) } };
  const out = await graph(`${conn.phone_number_id}/messages`, { token: conn.token, method: 'POST', body: payload });

  // Show the template as the customer sees it when we know its text.
  const body = b.text || (b.template.body ? b.template.body.replace(/\{\{(\d+)\}\}/g, (_, n) => b.template.params[Number(n) - 1] ?? '') : `[${b.template.name}]`);
  const row = await req.db(async (q) => {
    const m = (await q(
      `INSERT INTO messages (tenant_id, conversation_id, direction, source, wa_id, type, body, status, sent_by)
       VALUES ($1,$2,'out','api',$3,$4,$5,'sent',$6) RETURNING id`,
      [req.user.tenant_id, id, out.messages?.[0]?.id || null, b.text ? 'text' : 'template', body, req.user.id])).rows[0];
    await q('UPDATE conversations SET last_message_at = now(), last_preview = $2 WHERE id = $1', [id, body.slice(0, 120)]);
    return m;
  });
  res.status(201).json(row);
});

// An attachment of a message. Only people who can see the conversation get it.
// Types a browser could execute (HTML, SVG...) are always sent as a download, never rendered.
const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/(mp4|3gpp)|application\/pdf)$/;
router.get('/messages/:id/media', async (req, res) => {
  const id = uuid.parse(req.params.id);
  const m = await req.db(async (q) => (await q(
    `SELECT m.id, m.media_path, m.media_mime, m.media_name FROM messages m JOIN conversations cv ON cv.id = m.conversation_id
      WHERE m.id = $2 AND m.media_id IS NOT NULL AND ${VISIBLE}`, [scope(req), id])).rows[0]);
  if (!m) throw notFound();
  let rel = m.media_path;
  if (!rel) {
    try { rel = await downloadMedia(req.user.tenant_id, id); }
    catch (err) { throw new HttpError(502, `WhatsApp: ${err.message}`.slice(0, 200)); }
  }
  const file = path.join(MEDIA_DIR, rel || '');
  // The stored path always starts with this company's id; anything else is refused.
  if (!rel || !rel.startsWith(`${req.user.tenant_id}${path.sep}`) || !fs.existsSync(file)) throw notFound();
  const mime = INLINE.test(m.media_mime || '') ? m.media_mime : 'application/octet-stream';
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', `${mime === 'application/octet-stream' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(m.media_name || 'file')}`);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  fs.createReadStream(file).pipe(res);
});

export default router;
