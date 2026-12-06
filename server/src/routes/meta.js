// Connecting Facebook Pages (and their Instagram accounts) as lead sources.
import { Router } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../lib/errors.js';
import { requirePermission } from '../middleware/auth.js';
import { systemQuery } from '../db/index.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { getMeta, graph as waGraph } from '../lib/whatsapp.js';
import { tenantPlan } from '../lib/limits.js';
import { syncSubscription } from '../lib/meta-pages.js';
import { channelAvailable, channelSettings } from '../lib/channels.js';

// Same Graph helper as WhatsApp, with errors labelled for what the person is actually connecting.
const graph = async (...a) => { try { return await waGraph(...a); } catch (err) { err.message = err.message.replace(/^WhatsApp( is unreachable)?/, (m, u) => (u ? 'Meta is unreachable' : 'Meta')); throw err; } };

const router = Router();
const uuid = z.string().uuid();
const manage = requirePermission('integrations.manage');
const COLS = 'id, page_id, name, ig_id, ig_username, leads_enabled, leads_mode, comments_enabled, comments_mode, post_ids, ig_comments_enabled, ig_comments_mode, messages_enabled, messages_mode, ig_messages_enabled, ig_messages_mode, last_error, updated_at';
const allowed = async (q) => { const plan = await tenantPlan(q); return !plan?.name || plan.features?.meta === true; };

router.get('/meta/config', async (req, res) => {
  const meta = await getMeta();
  const ch = await channelSettings();
  res.json({ allowed: await req.db(allowed), available: await req.db((q) => channelAvailable(q, 'meta')), sources: { ig_comments: ch.ig_comments === true, messages: ch.messages === true }, ready: Boolean(meta.appId && meta.appSecret && meta.pagesConfigId), app_id: meta.appId, config_id: meta.pagesConfigId, graph_version: meta.graphVersion });
});

router.get('/meta/pages', async (req, res) => res.json((await req.db((q) => q(`SELECT ${COLS} FROM meta_pages ORDER BY name`))).rows));

// Back from Meta's sign-in with a one-time code: learn which Pages the person manages and keep a token for each.
// Nothing is switched on yet; the company chooses per Page what it wants to receive.
router.post('/meta/connect', manage, async (req, res) => {
  const b = z.object({
    code: z.string().min(10).max(2000),
    redirect_uri: z.string().url().max(300).refine((v) => new URL(v).pathname === '/connect/meta' && !new URL(v).search, 'Unexpected return address'),
  }).parse(req.body);
  if (!(await req.db(allowed))) throw new HttpError(402, 'Facebook and Instagram are not included in your plan');
  if (!(await req.db((q) => channelAvailable(q, 'meta')))) throw new HttpError(403, 'This integration is not available yet');
  const meta = await getMeta();
  if (!meta.appId || !meta.appSecret) throw new HttpError(400, 'The Meta app is not set up yet');
  const qs = (o) => new URLSearchParams(o).toString();
  const short = await graph(`oauth/access_token?${qs({ client_id: meta.appId, client_secret: meta.appSecret, code: b.code, redirect_uri: b.redirect_uri })}`, { token: '' });
  // A long-lived user token gives Page tokens that do not expire.
  const long = await graph(`oauth/access_token?${qs({ grant_type: 'fb_exchange_token', client_id: meta.appId, client_secret: meta.appSecret, fb_exchange_token: short.access_token })}`, { token: '' });
  const pages = (await graph('me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100', { token: long.access_token || short.access_token })).data || [];
  if (!pages.length) throw new HttpError(400, 'No Facebook Page was shared. Choose at least one Page in the Meta window.');
  const taken = [];
  for (const p of pages) {
    if (!p.access_token) continue;
    // A Page already connected by another company stays with it.
    const other = (await systemQuery('SELECT tenant_id FROM meta_pages WHERE page_id = $1', [String(p.id)])).rows[0];
    if (other && other.tenant_id !== req.user.tenant_id) { taken.push(p.name); continue; }
    await req.db((q) => q(
      `INSERT INTO meta_pages (tenant_id, page_id, name, token_enc, ig_id, ig_username) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (page_id) DO UPDATE SET name = EXCLUDED.name, token_enc = EXCLUDED.token_enc, ig_id = EXCLUDED.ig_id, ig_username = EXCLUDED.ig_username, last_error = NULL, updated_at = now()`,
      [req.user.tenant_id, String(p.id), p.name || String(p.id), encrypt(p.access_token), p.instagram_business_account?.id || null, p.instagram_business_account?.username || null]));
  }
  res.json({ pages: (await req.db((q) => q(`SELECT ${COLS} FROM meta_pages ORDER BY name`))).rows, taken });
});

const loadPage = async (q, id) => { const p = (await q('SELECT * FROM meta_pages WHERE id = $1', [id])).rows[0]; if (!p) throw notFound(); return p; };

// Switch sources on or off for one Page, then tell Meta what to send.
router.patch('/meta/pages/:id', manage, async (req, res) => {
  const id = uuid.parse(req.params.id);
  const b = z.object({
    leads_enabled: z.boolean(), leads_mode: z.enum(['pipeline', 'review']), comments_enabled: z.boolean(), ig_comments_enabled: z.boolean(),
    comments_mode: z.enum(['pipeline', 'review']).default('review'), ig_comments_mode: z.enum(['pipeline', 'review']).default('review'),
    messages_enabled: z.boolean().default(false), messages_mode: z.enum(['pipeline', 'review']).default('review'),
    ig_messages_enabled: z.boolean().default(false), ig_messages_mode: z.enum(['pipeline', 'review']).default('review'),
    post_ids: z.array(z.string().regex(/^\d{1,40}_\d{1,40}$/)).max(200).nullable(),
  }).parse(req.body);
  // Sources the platform has not opened yet cannot be switched on, whatever the request says.
  const ch = await channelSettings();
  if (!ch.ig_comments) b.ig_comments_enabled = false;
  if (!ch.messages) { b.messages_enabled = false; b.ig_messages_enabled = false; }
  const page = await req.db(async (q) => {
    const cur = await loadPage(q, id);
    return (await q(
      `UPDATE meta_pages SET leads_enabled = $2, leads_mode = $3, comments_enabled = $4, ig_comments_enabled = $5, post_ids = $6, comments_mode = $7, ig_comments_mode = $8,
              messages_enabled = $9, messages_mode = $10, ig_messages_enabled = $11, ig_messages_mode = $12, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, b.leads_enabled, b.leads_mode, b.comments_enabled, b.ig_comments_enabled && Boolean(cur.ig_id), b.post_ids?.length ? b.post_ids : null, b.comments_mode, b.ig_comments_mode,
        b.messages_enabled, b.messages_mode, b.ig_messages_enabled && Boolean(cur.ig_id), b.ig_messages_mode])).rows[0];
  });
  let error = null; let refused = false;
  try { refused = Boolean((await syncSubscription(page)).messagesRefused); } catch (err) { error = err.message.replace(/^WhatsApp/, 'Meta'); }
  // Messages that Meta does not allow yet are switched back off, so the screen shows what is really on.
  await req.db((q) => q(`UPDATE meta_pages SET last_error = $2, messages_enabled = messages_enabled AND NOT $3, ig_messages_enabled = ig_messages_enabled AND NOT $3 WHERE id = $1`, [id, error, refused]));
  if (error) throw new HttpError(400, error);
  const saved = (await req.db((q) => q(`SELECT ${COLS} FROM meta_pages WHERE id = $1`, [id]))).rows[0];
  res.json(refused ? { ...saved, notice: 'messages_unavailable' } : saved);
});

// The Page's recent posts, to choose which ones to follow for comments.
router.get('/meta/pages/:id/posts', manage, async (req, res) => {
  const page = await req.db((q) => loadPage(q, uuid.parse(req.params.id)));
  const data = (await graph(`${page.page_id}/posts?fields=id,message,permalink_url,created_time&limit=30`, { token: decrypt(page.token_enc) })).data || [];
  res.json(data.map((p) => ({ id: p.id, message: (p.message || '').slice(0, 200), url: p.permalink_url || null, created_time: p.created_time })));
});

router.delete('/meta/pages/:id', manage, async (req, res) => {
  const id = uuid.parse(req.params.id);
  const page = await req.db((q) => loadPage(q, id));
  try { await syncSubscription({ ...page, leads_enabled: false, comments_enabled: false, ig_comments_enabled: false, messages_enabled: false, ig_messages_enabled: false }); } catch { /* disconnect anyway */ }
  await req.db((q) => q('DELETE FROM meta_pages WHERE id = $1', [id]));
  res.status(204).end();
});

export default router;
