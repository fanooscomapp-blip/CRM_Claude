// Facebook Pages and Instagram as lead sources. Meta calls our webhook when someone submits a lead ad form or
// comments; each event is matched to the company that connected that Page and handed to the pipeline or the review queue.
import { systemQuery, withTenant } from '../db/index.js';
import { decrypt } from './crypto.js';
import { graph } from './whatsapp.js';
import { deliver } from './intake-pipeline.js';

const pageBy = async (col, id) => (await systemQuery(`SELECT * FROM meta_pages WHERE ${col} = $1`, [String(id)])).rows[0];
const soft = async (fn) => { try { return await fn(); } catch { return null; } }; // detail lookups are nice-to-have

// Which form answer is which. Meta's standard question names come first; anything else is kept as text.
const KNOWN = { full_name: 'name', first_name: 'first', last_name: 'last', phone_number: 'phone', phone: 'phone', email: 'email', work_email: 'email', company_name: 'company' };
export function readLeadFields(fieldData) {
  const out = { extra: [] };
  for (const f of fieldData || []) {
    const value = (f.values || []).join(', ').trim();
    if (!value) continue;
    const key = KNOWN[String(f.name || '').toLowerCase()];
    if (key) out[key] ??= value; else out.extra.push(`${String(f.name).replace(/_/g, ' ')}: ${value}`);
  }
  out.name ??= [out.first, out.last].filter(Boolean).join(' ') || null;
  return out;
}

// A lead ad form was submitted. It carries a real name and phone; the company chooses whether it becomes a deal
// straight away (handed out by its distribution rules) or waits for review.
async function onLeadgen(v) {
  const page = await pageBy('page_id', v.page_id);
  if (!page?.leads_enabled) return 'ignored';
  const token = decrypt(page.token_enc);
  let lead;
  try { lead = await graph(`${v.leadgen_id}?fields=id,created_time,field_data,ad_id,ad_name,campaign_name,form_id,platform`, { token }); }
  catch { lead = await graph(`${v.leadgen_id}?fields=id,created_time,field_data,form_id`, { token }); } // ad details need extra permissions
  const form = await soft(() => graph(`${lead.form_id || v.form_id}?fields=name`, { token }));
  const f = readLeadFields(lead.field_data);
  const instagram = String(lead.platform || '').toLowerCase().startsWith('ig');
  return (await deliver(page.tenant_id, page.leads_mode, {
    channel: instagram ? 'instagram_lead' : 'facebook_lead', name: f.name, phone: f.phone, email: f.email, company: f.company, body: f.extra.join('\n'),
    source_label: [lead.campaign_name, lead.ad_name, form?.name].filter(Boolean).join(' › ') || page.name,
    title: f.name && form?.name ? `${f.name} · ${form.name}` : null, sender_key: `lead:${v.leadgen_id}`, external_id: v.leadgen_id })).result;
}

// Someone commented on a Page post. A comment has a name and a text, no phone.
async function onPageComment(pageId, v) {
  if (v.item !== 'comment' || v.verb !== 'add') return 'ignored';
  const page = await pageBy('page_id', pageId);
  if (!page?.comments_enabled || !v.from?.id || String(v.from.id) === String(page.page_id)) return 'ignored'; // the Page's own replies are not leads
  if (page.post_ids && !page.post_ids.includes(String(v.post_id))) return 'other post';
  const post = await soft(() => graph(`${v.post_id}?fields=message,permalink_url`, { token: decrypt(page.token_enc) }));
  const label = [page.name, (post?.message || '').replace(/\s+/g, ' ').slice(0, 90)].filter(Boolean).join(' · ');
  return (await deliver(page.tenant_id, page.comments_mode, { channel: 'facebook_comment', name: v.from.name, body: v.message, source_label: label,
    source_url: v.permalink_url || v.post?.permalink_url || post?.permalink_url, sender_key: v.from.id, external_id: v.comment_id })).result;
}

async function onInstagramComment(igId, v) {
  const page = await pageBy('ig_id', igId);
  if (!page?.ig_comments_enabled || !v.from?.id || String(v.from.id) === String(igId)) return 'ignored';
  const media = v.media?.id ? await soft(() => graph(`${v.media.id}?fields=permalink,caption`, { token: decrypt(page.token_enc) })) : null;
  const label = [`@${page.ig_username || page.name}`, (media?.caption || '').replace(/\s+/g, ' ').slice(0, 90)].filter(Boolean).join(' · ');
  return (await deliver(page.tenant_id, page.ig_comments_mode, { channel: 'instagram_comment', name: v.from.username ? `@${v.from.username}` : null, body: v.text, source_label: label,
    source_url: media?.permalink, sender_key: v.from.id, external_id: v.id })).result;
}

// A private message to the Page (Messenger) or to its Instagram account. Only what the customer wrote counts:
// the business's own replies ("echoes") are skipped. Replies are written in Messenger or Instagram, not here.
const inboxUrl = (page) => `https://business.facebook.com/latest/inbox/all?asset_id=${page.page_id}`;
const messageText = (m) => m.text || (m.attachments || []).map((a) => `[${a.type || 'attachment'}]`).join(' ') || null;

async function onMessenger(pageId, ev) {
  if (!ev.message || ev.message.is_echo || !ev.sender?.id) return 'ignored';
  const page = await pageBy('page_id', pageId);
  if (!page?.messages_enabled || String(ev.sender.id) === String(page.page_id)) return 'ignored';
  const who = await soft(() => graph(`${ev.sender.id}?fields=name,first_name,last_name`, { token: decrypt(page.token_enc) }));
  return (await deliver(page.tenant_id, page.messages_mode, { channel: 'messenger', name: who?.name || [who?.first_name, who?.last_name].filter(Boolean).join(' ') || null,
    body: messageText(ev.message), source_label: `${page.name} · Messenger`, source_url: inboxUrl(page), sender_key: ev.sender.id, external_id: ev.message.mid })).result;
}

async function onInstagramMessage(igId, ev) {
  if (!ev.message || ev.message.is_echo || !ev.sender?.id || String(ev.sender.id) === String(igId)) return 'ignored';
  const page = await pageBy('ig_id', igId);
  if (!page?.ig_messages_enabled) return 'ignored';
  const who = await soft(() => graph(`${ev.sender.id}?fields=name,username`, { token: decrypt(page.token_enc) }));
  return (await deliver(page.tenant_id, page.ig_messages_mode, { channel: 'instagram_message', name: who?.name || (who?.username ? `@${who.username}` : null),
    body: messageText(ev.message), source_label: `@${page.ig_username || page.name} · Instagram Direct`, source_url: inboxUrl(page), sender_key: ev.sender.id, external_id: ev.message.mid })).result;
}

// Entry point for webhook payloads whose object is "page" or "instagram".
export async function processPagesWebhook(payload) {
  const results = [];
  for (const entry of payload?.entry || []) {
    for (const ev of entry.messaging || []) {
      try { results.push(await (payload.object === 'instagram' ? onInstagramMessage(entry.id, ev) : onMessenger(entry.id, ev))); }
      catch (err) { results.push(`failed: ${err.message}`); }
    }
    for (const change of entry.changes || []) {
      try {
        if (payload.object === 'page' && change.field === 'leadgen') results.push(await onLeadgen(change.value || {}));
        else if (payload.object === 'page' && change.field === 'feed') results.push(await onPageComment(entry.id, change.value || {}));
        else if (payload.object === 'instagram' && change.field === 'comments') results.push(await onInstagramComment(entry.id, change.value || {}));
      } catch (err) { results.push(`failed: ${err.message}`); }
    }
  }
  if (results.length) console.log(`meta pages webhook: ${results.join(', ')}`);
  return results;
}

// Tells Meta which events this Page should send us, to match what the company switched on.
export async function syncSubscription(page) {
  const token = decrypt(page.token_enc);
  const fields = [page.leads_enabled && 'leadgen', (page.comments_enabled || page.ig_comments_enabled) && 'feed',
    (page.messages_enabled || page.ig_messages_enabled) && 'messages'].filter(Boolean);
  const apply = async (list) => {
    if (!list.length) { await soft(() => graph(`${page.page_id}/subscribed_apps`, { token, method: 'DELETE' })); return; }
    await graph(`${page.page_id}/subscribed_apps?subscribed_fields=${list.join(',')}`, { token, method: 'POST' });
  };
  try { await apply(fields); return {}; } catch (err) {
    // Meta has not granted the app the messaging permission (yet): keep leads and comments working, and say so.
    if (!fields.includes('messages') || !/pages_messaging|messages field/i.test(err.message)) throw err;
    await apply(fields.filter((f) => f !== 'messages'));
    return { messagesRefused: true };
  }
}
