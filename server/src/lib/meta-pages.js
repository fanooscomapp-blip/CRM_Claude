// Facebook Pages and Instagram as lead sources. Meta calls our webhook when someone submits a lead ad form or
// comments; each event is matched to the company that connected that Page and handed to the pipeline or the review queue.
import { systemQuery, withTenant } from '../db/index.js';
import { decrypt } from './crypto.js';
import { graph } from './whatsapp.js';
import { addIntake } from './intake.js';
import { assertLeadSlot } from './limits.js';
import { findOrCreateContact } from './contacts.js';
import { pickOwner } from './distribution.js';
import { insertLead } from '../routes/crm.js';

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

// A lead ad form was submitted. The form has a real name and phone, so by default it goes straight into the
// pipeline and is handed out by the company's distribution rules; anything that prevents that sends it to review instead.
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
  const channel = instagram ? 'instagram_lead' : 'facebook_lead';
  const label = [lead.campaign_name, lead.ad_name, form?.name].filter(Boolean).join(' › ') || `${page.name}`;
  const body = f.extra.join('\n');
  const review = () => addIntake(page.tenant_id, { channel, name: f.name, phone: f.phone, email: f.email, body, source_label: label, sender_key: `lead:${v.leadgen_id}`, external_id: v.leadgen_id });
  if (page.leads_mode === 'review' || !f.name) return (await review()).result;
  try {
    return await withTenant(page.tenant_id, async (q) => {
      const seen = await q('INSERT INTO intake_seen (tenant_id, channel, external_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [page.tenant_id, channel, v.leadgen_id]);
      if (!seen.rowCount) return 'duplicate';
      await assertLeadSlot(q);
      const req = { user: { tenant_id: page.tenant_id, id: null } }; // created by the system, not by a user
      const source = instagram ? 'instagram' : 'facebook';
      const contact = await findOrCreateContact(q, req, { name: f.name, phone: f.phone, email: f.email, company: f.company });
      const leadId = await insertLead(q, req, contact.id, f.name, { title: form?.name ? `${f.name} · ${form.name}` : null, source }, await pickOwner(q, source));
      await q('UPDATE leads SET source_detail = $2 WHERE id = $1', [leadId, label]);
      if (body) await q("INSERT INTO activities (tenant_id, lead_id, type, body) VALUES ($1,$2,'note',$3)", [page.tenant_id, leadId, `${label}\n\n${body}`.slice(0, 5000)]);
      return 'lead';
    });
  } catch (err) {
    console.warn(`meta lead to pipeline failed, sent to review: ${err.message}`);
    await systemQuery('DELETE FROM intake_seen WHERE tenant_id = $1 AND channel = $2 AND external_id = $3', [page.tenant_id, channel, v.leadgen_id]);
    return (await review()).result;
  }
}

// Someone commented on a Page post. A comment has a name and a text, no phone: it waits in the review queue.
async function onPageComment(pageId, v) {
  if (v.item !== 'comment' || v.verb !== 'add') return 'ignored';
  const page = await pageBy('page_id', pageId);
  if (!page?.comments_enabled || !v.from?.id || String(v.from.id) === String(page.page_id)) return 'ignored'; // the Page's own replies are not leads
  if (page.post_ids && !page.post_ids.includes(String(v.post_id))) return 'other post';
  const post = await soft(() => graph(`${v.post_id}?fields=message,permalink_url`, { token: decrypt(page.token_enc) }));
  const label = [page.name, (post?.message || '').replace(/\s+/g, ' ').slice(0, 90)].filter(Boolean).join(' · ');
  return (await addIntake(page.tenant_id, { channel: 'facebook_comment', name: v.from.name, body: v.message, source_label: label,
    source_url: v.permalink_url || v.post?.permalink_url || post?.permalink_url, sender_key: v.from.id, external_id: v.comment_id })).result;
}

async function onInstagramComment(igId, v) {
  const page = await pageBy('ig_id', igId);
  if (!page?.ig_comments_enabled || !v.from?.id || String(v.from.id) === String(igId)) return 'ignored';
  const media = v.media?.id ? await soft(() => graph(`${v.media.id}?fields=permalink,caption`, { token: decrypt(page.token_enc) })) : null;
  const label = [`@${page.ig_username || page.name}`, (media?.caption || '').replace(/\s+/g, ' ').slice(0, 90)].filter(Boolean).join(' · ');
  return (await addIntake(page.tenant_id, { channel: 'instagram_comment', name: v.from.username ? `@${v.from.username}` : null, body: v.text, source_label: label,
    source_url: media?.permalink, sender_key: v.from.id, external_id: v.id })).result;
}

// Entry point for webhook payloads whose object is "page" or "instagram".
export async function processPagesWebhook(payload) {
  const results = [];
  for (const entry of payload?.entry || []) {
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
  const fields = [page.leads_enabled && 'leadgen', (page.comments_enabled || page.ig_comments_enabled) && 'feed'].filter(Boolean);
  if (!fields.length) { await soft(() => graph(`${page.page_id}/subscribed_apps`, { token, method: 'DELETE' })); return; }
  await graph(`${page.page_id}/subscribed_apps?subscribed_fields=${fields.join(',')}`, { token, method: 'POST' });
}
