import { systemQuery, withTenant } from '../db/index.js';
import { config } from './config.js';
import { decrypt } from './crypto.js';
import { HttpError } from './errors.js';
import { normalizePhone } from './contacts.js';
import { pickOwner } from './distribution.js';
import { planAway, sendDueAway } from './away.js';

// Meta app settings: the super admin's screen first (secret encrypted in the database), then .env.
export async function getMeta() {
  const v = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'meta'")).rows[0]?.value || {};
  return {
    appId: v.app_id || config.meta.appId,
    appSecret: v.app_secret_enc ? decrypt(v.app_secret_enc) : config.meta.appSecret,
    verifyToken: v.verify_token || config.meta.verifyToken,
    configId: v.config_id || '',
    pagesConfigId: v.pages_config_id || '', // Facebook Login for Business configuration used to connect Pages
    graphVersion: v.graph_version || process.env.META_GRAPH_VERSION || 'v27.0',
  };
}

const GRAPH_BASE = () => (process.env.META_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '');
const GRAPH_VERSION = () => (process.env.META_GRAPH_VERSION ? `/${process.env.META_GRAPH_VERSION}` : '');

// Calls the Graph API. Meta's own error text is passed on so the user can see what to fix.
export async function graph(path, { token, method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${GRAPH_BASE()}${GRAPH_VERSION()}/${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    throw new HttpError(502, `WhatsApp is unreachable: ${err.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Keep Meta's own reason in the log (never the token: only the path before the query string).
    console.warn(`graph ${method} ${path.split('?')[0]} -> ${res.status}: ${JSON.stringify(data?.error || data).slice(0, 400)}`);
    const failure = new HttpError(400, `WhatsApp: ${data?.error?.message || `request failed (${res.status})`}`.slice(0, 300));
    failure.graph = data?.error || null; // lets callers react to a specific Meta error code
    throw failure;
  }
  return data;
}

// Text shown in the thread for each kind of WhatsApp message (media itself is not downloaded yet).
export function messageText(m) {
  switch (m.type) {
    case 'text': return m.text?.body || '';
    case 'button': return m.button?.text || '';
    case 'interactive': return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '';
    case 'image': case 'video': case 'document': case 'audio': case 'sticker':
      return m[m.type]?.caption || '';
    case 'location': return [m.location?.name, m.location?.address].filter(Boolean).join(' - ');
    default: return '';
  }
}

// Who a WhatsApp message is from or to. A person is known by a phone number, by Meta's business-scoped
// user ID (when they took a username and keep their number to themselves), or by both.
const BSUID = /^[A-Z]{2}\.[A-Za-z0-9.]{1,140}$/;
export function waIdentity({ phone, userId, username, name }) {
  const p = phone ? normalizePhone(`+${String(phone).replace(/^\+/, '')}`) : null;
  const u = typeof userId === 'string' && BSUID.test(userId) ? userId : null;
  const handle = typeof username === 'string' ? username.replace(/^@/, '').trim().slice(0, 60) : '';
  return { phone: p, userId: u, username: handle || null, name: (name || '').trim().slice(0, 160) || null };
}

// Find the contact inside a tenant, or create it. `q` must be tenant-scoped. The WhatsApp ID is the steadier
// key, so it is tried first; a contact known only by phone gains its ID (and the other way round) the first
// time a message carries both, so one person stays one contact.
async function contactFor(q, tenantId, who) {
  const { phone, userId, username, name } = who;
  if (!phone && !userId) return null;
  const cols = 'id, name, phone, wa_user_id, wa_username, wa_ignored';
  const byId = userId ? (await q(`SELECT ${cols} FROM contacts WHERE wa_user_id = $1`, [userId])).rows[0] : null;
  const byPhone = phone ? (await q(`SELECT ${cols} FROM contacts WHERE phone = $1`, [phone])).rows[0] : null;
  const found = byId || byPhone;
  if (found) {
    const set = {};
    if (userId && !found.wa_user_id && !byId) set.wa_user_id = userId;         // known by phone, now also by ID
    if (phone && !found.phone && !byPhone) set.phone = phone;                    // the number became visible
    if (username && found.wa_username !== username) set.wa_username = username;
    // a placeholder name (the "@handle" or number we had to use) gives way to a real one
    if (name && (found.name === found.phone || found.name === `@${found.wa_username}` || found.name === 'WhatsApp')) set.name = name;
    const keys = Object.keys(set);
    if (keys.length) await q(`UPDATE contacts SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [found.id, ...keys.map((k) => set[k])]);
    return { ...found, ...set, created: false };
  }
  const row = (await q(`INSERT INTO contacts (tenant_id, name, phone, wa_user_id, wa_username) VALUES ($1,$2,$3,$4,$5) RETURNING ${cols}`,
    [tenantId, name || (username ? `@${username}` : phone) || 'WhatsApp', phone, userId, username])).rows[0];
  return { ...row, created: true };
}
const contactForPhone = (q, tenantId, phone, name) => contactFor(q, tenantId, waIdentity({ phone, name }));

// How to address a message to a contact: the phone when we have it, otherwise the WhatsApp ID.
export function waRecipient(contact) {
  if (contact.phone) return { to: contact.phone.replace(/^\+/, '') };
  if (contact.wa_user_id) return { recipient: contact.wa_user_id };
  return null;
}

async function conversationFor(q, tenantId, connectionId, contactId) {
  const found = (await q('SELECT id FROM conversations WHERE connection_id = $1 AND contact_id = $2', [connectionId, contactId])).rows[0];
  if (found) return found.id;
  // New conversations go to whoever owns this contact's most recent deal, if anyone.
  const owner = (await q('SELECT owner_id FROM leads WHERE contact_id = $1 AND owner_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1', [contactId])).rows[0];
  return (await q('INSERT INTO conversations (tenant_id, connection_id, contact_id, assigned_to) VALUES ($1,$2,$3,$4) RETURNING id',
    [tenantId, connectionId, contactId, owner?.owner_id || null])).rows[0].id;
}
export { conversationFor };

// Who may see a conversation. $1 = the user ids this person may see (null = everyone); alias cv.
// Their own and their team's chats and deals - and, when the company opens deals by hand, the live
// chats that nobody owns yet and that have no deal: anyone working the chat screen can pick those up.
// On top of that, a number can be kept to chosen employees: then its chats show only to them, to whoever manages
// the integrations, and to the person a chat or its deal already belongs to (so nobody loses a deal they are
// working when they are taken off a number). The person comes from the request (see withTenant).
const ME = "NULLIF(current_setting('app.user_id', true), '')::uuid";
export const NUMBER_OPEN_TO_ME = (conn) => `(NOT EXISTS (SELECT 1 FROM whatsapp_connections wc WHERE wc.id = ${conn} AND wc.restricted)
  OR current_setting('app.wa_all', true) = '1'
  OR EXISTS (SELECT 1 FROM whatsapp_connection_users wu WHERE wu.connection_id = ${conn} AND wu.user_id = ${ME}))`;
export const CONV_VISIBLE = `(($1::uuid[] IS NULL OR cv.assigned_to = ANY($1)
  OR EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = cv.contact_id AND l.owner_id = ANY($1))
  OR (cv.live AND cv.assigned_to IS NULL AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = cv.contact_id)
      AND (SELECT t.wa_lead_mode FROM tenants t WHERE t.id = cv.tenant_id) = 'manual'))
  AND (${NUMBER_OPEN_TO_ME('cv.connection_id')} OR cv.assigned_to = ${ME}
       OR EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = cv.contact_id AND l.owner_id = ${ME})))`;

// The numbers a company may run: the plan's own plus the extra ones it holds. Numbers beyond that (after a move to
// a smaller plan) stay connected and keep receiving, but nothing can be sent from them: the oldest ones stay in use.
export async function numberLimit(q) {
  return (await q('SELECT COALESCE(p.wa_numbers, 1) + t.extra_numbers AS n FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id')).rows[0]?.n ?? 1;
}
export const OVER_LIMIT = (limit) => `(SELECT count(*) FROM whatsapp_connections o WHERE (o.created_at, o.id) < (w.created_at, w.id)) >= ${Number(limit)}`;

// A first message from someone with no open deal becomes a new lead (source: whatsapp), within the plan limit.
// With automatic distribution on, the lead (and its conversation) goes straight to the next available person.
// Not when the company opens deals by hand, and never for a number marked "not a customer".
// A returning customer: someone with no open deal whose last deal was closed (won or lost). Null for anyone else.
export async function previousDeal(q, contactId) {
  return (await q(
    `SELECT l.id, l.name AS title, l.owner_id, l.closed_at, l.lost_reason, l.lost_reason_code, s.name AS stage_name, s.kind AS stage_kind, s.pipeline_id,
            u.name AS owner_name, COALESCE(u.is_active, false) AS owner_active
       FROM leads l JOIN stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.owner_id
      WHERE l.contact_id = $1 AND s.kind <> 'open'
        AND NOT EXISTS (SELECT 1 FROM leads o JOIN stages os ON os.id = o.stage_id WHERE o.contact_id = $1 AND os.kind = 'open')
      ORDER BY COALESCE(l.closed_at, l.stage_changed_at) DESC LIMIT 1`, [contactId])).rows[0] || null;
}

// Put a lost deal back to work: the first open stage of its own pipeline, with all its history. `userId` is who did
// it (null when the customer's own message did). Returns false when the pipeline has no open stage.
export async function reopenDeal(q, tenantId, prev, ownerId, userId = null) {
  const stage = (await q("SELECT id, name FROM stages WHERE pipeline_id = $1 AND kind = 'open' ORDER BY position LIMIT 1", [prev.pipeline_id])).rows[0];
  if (!stage) return false;
  await q(`UPDATE leads SET stage_id = $2, stage_changed_at = now(), closed_at = NULL, lost_reason = NULL, lost_reason_code = NULL, owner_id = $3, updated_at = now() WHERE id = $1`, [prev.id, stage.id, ownerId]);
  await q("INSERT INTO activities (tenant_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'stage_change',$4)", [tenantId, prev.id, userId, `${prev.stage_name} → ${stage.name}${userId ? '' : ' · WhatsApp'}`]);
  return true;
}

async function ensureLead(q, tenantId, contact, convId, mode) {
  if (mode !== 'auto' || contact.wa_ignored) return;
  const open = await q(`SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = $1 AND s.kind = 'open' LIMIT 1`, [contact.id]);
  if (open.rowCount) return;
  // Someone we know. A lost deal is picked up again where it is, with its history; after a won one a new deal
  // starts. Either way it goes to whoever had them, while that person still works here.
  const prev = await previousDeal(q, contact.id);
  if (prev?.stage_kind === 'lost') {
    const keep = prev.owner_active ? prev.owner_id : await pickOwner(q, 'whatsapp');
    if (await reopenDeal(q, tenantId, prev, keep)) {
      if (keep) {
        await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1 AND assigned_to IS NULL', [convId, keep]);
        await q(`INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, conversation_id) VALUES ($1,$2,'wa_returning',$3,$4,$5)`, [tenantId, keep, contact.name, prev.id, convId]);
      }
      return;
    }
  }
  const plan = (await q('SELECT p.max_leads FROM tenants t LEFT JOIN plans p ON p.id = t.plan_id')).rows[0];
  if (plan?.max_leads != null && (await q('SELECT count(*)::int AS n FROM leads')).rows[0].n >= plan.max_leads) return;
  const owner = prev?.owner_active ? prev.owner_id : await pickOwner(q, 'whatsapp');
  const lead = (await q(
    `INSERT INTO leads (tenant_id, contact_id, name, source, owner_id, stage_id)
     SELECT $1, $2, $3, 'whatsapp', $4, s.id FROM stages s JOIN pipelines p ON p.id = s.pipeline_id
      WHERE p.is_default ORDER BY s.position LIMIT 1 RETURNING id`, [tenantId, contact.id, contact.name, owner])).rows[0];
  if (!lead) return;
  await q("INSERT INTO activities (tenant_id, lead_id, type, body) VALUES ($1,$2,'created','WhatsApp')", [tenantId, lead.id]);
  if (owner) {
    await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1 AND assigned_to IS NULL', [convId, owner]);
    await q(`INSERT INTO notifications (tenant_id, user_id, type, title, lead_id) VALUES ($1,$2,'lead_assigned',$3,$4)`, [tenantId, owner, contact.name, lead.id]);
  }
}

const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];
const mediaOf = (m) => (MEDIA_TYPES.includes(m.type) && m[m.type]?.id
  ? { id: String(m[m.type].id), mime: (m[m.type].mime_type || '').split(';')[0] || null, name: (m[m.type].filename || '').slice(0, 200) || null }
  : null);

// Returns the new message id, or null when Meta re-delivered a message we already have.
async function storeMessage(q, tenantId, conversationId, m) {
  const r = await q(
    `INSERT INTO messages (tenant_id, conversation_id, direction, source, wa_id, type, body, status, media_id, media_mime, media_name, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$10,$11,$12,
       -- Meta's timestamps are whole seconds: for live messages use arrival time so threads keep their order;
       -- keep Meta's time only for messages that are genuinely old (delayed delivery, history).
       CASE WHEN to_timestamp($9::double precision) < now() - interval '1 minute' THEN to_timestamp($9::double precision) ELSE now() END)
     ON CONFLICT (tenant_id, wa_id) WHERE wa_id IS NOT NULL DO NOTHING RETURNING id`,
    [tenantId, conversationId, m.direction, m.source, m.waId, m.type, m.body, m.status, m.timestamp || null,
      m.media?.id || null, m.media?.mime || null, m.media?.name || null]);
  return r.rows[0]?.id || null;
}

// Handle one webhook payload from Meta. Each number is looked up in our own table to find its tenant;
// nothing in the payload can pick the tenant.
export async function processWebhook(payload) {
  const toDownload = []; let awayPlanned = false;
  for (const entry of payload?.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;
      const conn = (await systemQuery('SELECT id, tenant_id FROM whatsapp_connections WHERE phone_number_id = $1', [String(phoneNumberId)])).rows[0];
      if (!conn) { console.warn(`meta webhook: phone_number_id ${phoneNumberId} is not connected to any company`); continue; }
      // The people in this delivery, findable by phone or by WhatsApp ID (either may be missing).
      const people = new Map();
      for (const c of value.contacts || []) {
        const info = { phone: c.wa_id, userId: c.user_id, username: c.profile?.username, name: c.profile?.name };
        if (c.wa_id) people.set(String(c.wa_id), info);
        if (c.user_id) people.set(String(c.user_id), info);
      }
      const who = (phone, userId) => {
        const known = people.get(String(phone || '')) || people.get(String(userId || '')) || {};
        return waIdentity({ phone: phone || known.phone, userId: userId || known.userId, username: known.username, name: known.name });
      };

      await withTenant(conn.tenant_id, async (q) => {
        const mode = (await q('SELECT wa_lead_mode FROM tenants')).rows[0]?.wa_lead_mode || 'auto';
        // Messages from customers.
        for (const m of value.messages || []) {
          // The person got a new WhatsApp ID (they changed their number): keep them the same contact.
          if (m.type === 'system' && m.system?.type === 'user_changed_user_id') {
            const next = waIdentity({ userId: m.system.user_id }).userId;
            const prev = waIdentity({ userId: m.from_user_id }).userId || waIdentity({ userId: (String(m.system.body || '').match(/from (\S+) to /) || [])[1] }).userId;
            if (next && prev && next !== prev) {
              await q(`UPDATE contacts SET wa_user_id = $2 WHERE wa_user_id = $1 AND NOT EXISTS (SELECT 1 FROM contacts WHERE wa_user_id = $2)`, [prev, next]);
            }
            continue;
          }
          if (m.type === 'reaction') continue;
          const contact = await contactFor(q, conn.tenant_id, who(m.from, m.from_user_id));
          if (!contact) continue;
          const convId = await conversationFor(q, conn.tenant_id, conn.id, contact.id);
          const body = messageText(m);
          const isNew = await storeMessage(q, conn.tenant_id, convId, { direction: 'in', source: 'customer', waId: m.id, type: m.type, body, status: 'received', timestamp: m.timestamp, media: mediaOf(m) });
          if (!isNew) continue;
          if (mediaOf(m)) toDownload.push([conn.tenant_id, isNew]);
          // An ignored number makes no deal and tells nobody. Its new messages are still counted on the chat itself, so the
          // "not a customer" list shows that it wrote again - the menu's count and the bell leave it out.
          if (contact.wa_ignored) {
            await q('UPDATE conversations SET last_message_at = now(), last_inbound_at = now(), last_preview = $2, unread = unread + 1, live = true WHERE id = $1', [convId, (body || `[${m.type}]`).slice(0, 120)]);
            continue;
          }
          const before = (await q(`UPDATE conversations cv SET last_message_at = now(), last_inbound_at = now(), last_preview = $2, unread = cv.unread + 1, live = true
                                    FROM conversations old WHERE cv.id = $1 AND old.id = cv.id RETURNING old.unread`, [convId, (body || `[${m.type}]`).slice(0, 120)])).rows[0];
          await ensureLead(q, conn.tenant_id, contact, convId, mode);
          // Outside this number's working hours: line up its automatic reply (once per closed period).
          if (await planAway(q, conn.id, convId)) awayPlanned = true;
          const conv = (await q(`SELECT cv.assigned_to, COALESCE((SELECT u.is_active FROM users u WHERE u.id = cv.assigned_to), false) AS holder_active, NOT EXISTS (SELECT 1 FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.contact_id = cv.contact_id AND s.kind = 'open') AS no_deal FROM conversations cv WHERE cv.id = $1`, [convId])).rows[0];
          // A returning customer (no open deal, a closed one before): a chat nobody holds goes back to whoever had their
          // last deal, and whoever holds it is told that they are back - once, when the chat turns unread.
          const back = conv.no_deal ? await previousDeal(q, contact.id) : null;
          let holder = conv.assigned_to;
          // Held by someone who no longer works here: nobody would see it. It becomes nobody's, so the team is told.
          if (holder && !conv.holder_active) { await q('UPDATE conversations SET assigned_to = NULL WHERE id = $1', [convId]); holder = null; }
          if (!holder && back?.owner_active) {
            await q('UPDATE conversations SET assigned_to = $2 WHERE id = $1 AND assigned_to IS NULL', [convId, back.owner_id]);
            holder = back.owner_id;
          }
          if (holder) {
            await q(`INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, conversation_id) VALUES ($1,$2,$3,$4,$5,$6)`,
              [conn.tenant_id, holder, back && before?.unread === 0 ? 'wa_returning' : 'whatsapp_message', contact.name, back && before?.unread === 0 ? back.id : null, convId]);
          } else if (mode === 'manual' && conv.no_deal && before?.unread === 0) {
            // Nobody owns this chat yet: tell everyone who can open a deal from it - once, when it turns unread, not per message.
            // On a number kept to chosen employees, only they (and whoever manages the integrations) are told.
            await q(`INSERT INTO notifications (tenant_id, user_id, type, title, conversation_id)
                     SELECT $1, u.id, 'whatsapp_message', $2, $3 FROM users u JOIN roles r ON r.id = u.role_id
                      WHERE u.is_active AND (r.is_system OR r.permissions ? 'leads.create')
                        AND (NOT EXISTS (SELECT 1 FROM whatsapp_connections wc WHERE wc.id = $4 AND wc.restricted)
                             OR r.is_system OR r.permissions ? 'integrations.manage'
                             OR EXISTS (SELECT 1 FROM whatsapp_connection_users wu WHERE wu.connection_id = $4 AND wu.user_id = u.id))`, [conn.tenant_id, contact.name, convId, conn.id]);
          }
        }
        // Messages the business sent from the WhatsApp Business mobile app (coexistence): show them, never re-send.
        for (const m of value.message_echoes || []) {
          const contact = await contactFor(q, conn.tenant_id, who(m.to, m.to_user_id));
          if (!contact) continue;
          const convId = await conversationFor(q, conn.tenant_id, conn.id, contact.id);
          const body = messageText(m);
          const isNew = await storeMessage(q, conn.tenant_id, convId, { direction: 'out', source: 'app', waId: m.id, type: m.type, body, status: 'sent', timestamp: m.timestamp, media: mediaOf(m) });
          if (isNew && mediaOf(m)) toDownload.push([conn.tenant_id, isNew]);
          if (isNew) await q('UPDATE conversations SET last_message_at = now(), last_preview = $2 WHERE id = $1', [convId, (body || `[${m.type}]`).slice(0, 120)]);
        }
        // Coexistence: the contact list of the WhatsApp Business app.
        for (const item of value.state_sync || []) {
          if (item.type !== 'contact' || item.action !== 'add') continue;
          const phone = normalizePhone(`+${String(item.contact?.phone_number || '').replace(/^\+/, '')}`);
          if (!phone) continue;
          const name = (item.contact.full_name || item.contact.first_name || '').trim().slice(0, 160);
          const existing = (await q('SELECT id, name FROM contacts WHERE phone = $1', [phone])).rows[0];
          if (!existing) await q('INSERT INTO contacts (tenant_id, name, phone) VALUES ($1,$2,$3)', [conn.tenant_id, name || phone, phone]);
          else if (name && existing.name === phone) await q('UPDATE contacts SET name = $2 WHERE id = $1', [existing.id, name]); // only replace a placeholder name
        }
        if (change.field === 'smb_app_state_sync' && (value.state_sync || []).length) {
          await q("UPDATE whatsapp_connections SET sync_status = CASE WHEN sync_status IN ('history','done','declined') THEN sync_status ELSE 'contacts' END WHERE id = $1", [conn.id]);
        }
        // Coexistence: past chats from the app. Stored as conversations only - old chats do not become new leads.
        for (const h of value.history || []) {
          if ((h.errors || []).some((e) => Number(e.code) === 2593109)) {
            await q("UPDATE whatsapp_connections SET sync_status = 'declined' WHERE id = $1", [conn.id]); // the business chose not to share history
            continue;
          }
          for (const th of h.threads || []) {
            const threadId = String(th.id || '');
            const customer = String(th.context?.wa_id || (BSUID.test(threadId) ? '' : threadId)).replace(/^\+/, '');
            const customerId = th.context?.user_id || (BSUID.test(threadId) ? threadId : null);
            const contact = await contactFor(q, conn.tenant_id, waIdentity({ phone: customer, userId: customerId, username: th.context?.username }));
            if (!contact) continue;
            const convId = await conversationFor(q, conn.tenant_id, conn.id, contact.id);
            for (const m of th.messages || []) {
              const inbound = (customer && String(m.from || '').replace(/^\+/, '') === customer) || (customerId && m.from_user_id === customerId);
              await storeMessage(q, conn.tenant_id, convId, { direction: inbound ? 'in' : 'out', source: inbound ? 'customer' : 'app', waId: m.id,
                type: m.type === 'media_placeholder' ? 'media' : m.type, body: messageText(m), status: m.history_context?.status || (inbound ? 'received' : 'sent'), timestamp: m.timestamp });
            }
            // Bring the conversation summary in line with what is now stored.
            await q(
              `UPDATE conversations cv SET
                 last_message_at = COALESCE((SELECT max(created_at) FROM messages WHERE conversation_id = cv.id), cv.last_message_at),
                 last_inbound_at = (SELECT max(created_at) FROM messages WHERE conversation_id = cv.id AND direction = 'in'),
                 last_preview = COALESCE((SELECT COALESCE(NULLIF(body, ''), '[' || type || ']') FROM messages WHERE conversation_id = cv.id ORDER BY created_at DESC LIMIT 1), cv.last_preview)
               WHERE cv.id = $1`, [convId]);
          }
          const progress = Number(h.metadata?.progress);
          if (Number.isFinite(progress)) {
            await q("UPDATE whatsapp_connections SET sync_progress = $2, sync_status = CASE WHEN $2 >= 100 THEN 'done' ELSE 'history' END WHERE id = $1 AND sync_status IS DISTINCT FROM 'declined'", [conn.id, progress]);
          }
        }
        // Delivery receipts for messages we sent.
        for (const s of value.statuses || []) {
          const rank = { sent: 1, delivered: 2, read: 3 };
          await q(
            `UPDATE messages SET status = $2, error = $3 WHERE wa_id = $1
              AND ($2 = 'failed' OR COALESCE(($4::jsonb ->> status)::int, 0) < ($4::jsonb ->> $2)::int)`,
            [s.id, s.status, s.errors?.[0]?.title || s.errors?.[0]?.message || null, JSON.stringify(rank)]);
        }
      });
    }
  }
  // Fetch attachments after the transaction has committed; the webhook answer does not wait for them.
  // A reply with no waiting time goes out now; the others are picked up by the timer.
  if (awayPlanned) processWebhook.away = sendDueAway().catch((err) => console.warn(`away replies failed: ${err.message}`));
  if (toDownload.length) {
    const { downloadMedia } = await import('./media.js');
    processWebhook.pending = Promise.allSettled(toDownload.map(([tenantId, id]) =>
      downloadMedia(tenantId, id).catch((err) => console.warn('whatsapp media download failed:', err.message))));
  }
}
