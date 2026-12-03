import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { systemQuery, withTenant } from '../db/index.js';
import { decrypt } from './crypto.js';
import { graph } from './whatsapp.js';

export const MEDIA_DIR = process.env.MEDIA_DIR || '/data/media';
const MAX_BYTES = 30 * 1024 * 1024;

// Downloads a message's media from Meta into this company's folder and records where it is.
// Meta only keeps media for a limited time, so this runs as soon as the message arrives.
export async function downloadMedia(tenantId, messageId) {
  const row = await withTenant(tenantId, async (q) => (await q(
    `SELECT m.media_id, m.media_path, c.token_enc FROM messages m
       JOIN conversations cv ON cv.id = m.conversation_id JOIN whatsapp_connections c ON c.id = cv.connection_id
      WHERE m.id = $1`, [messageId])).rows[0]);
  if (!row?.media_id || !row.token_enc) return null;
  if (row.media_path) return row.media_path;

  const token = decrypt(row.token_enc);
  const info = await graph(row.media_id, { token });
  const url = new URL(info.url);
  // Meta hands back an https download link; refuse anything else unless the API base is overridden for tests.
  if (url.protocol !== 'https:' && !process.env.META_GRAPH_BASE) throw new Error('unexpected media URL');
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`media download failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('media too large');

  // Stored under a random name: nothing from the sender ends up in a file path.
  const rel = path.join(tenantId, crypto.randomUUID());
  await fs.promises.mkdir(path.join(MEDIA_DIR, tenantId), { recursive: true });
  await fs.promises.writeFile(path.join(MEDIA_DIR, rel), buf);
  await systemQuery('UPDATE messages SET media_path = $2, media_mime = COALESCE(media_mime, $3) WHERE id = $1', [messageId, rel, info.mime_type || null]);
  return rel;
}
