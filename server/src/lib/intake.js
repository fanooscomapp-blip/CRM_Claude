// The review queue's single way in: every channel (email now; comments and ad forms next) hands its message here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withTenant } from '../db/index.js';
import { MEDIA_DIR } from './media.js';

const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// Stores one incoming message for a company. While a person is still waiting for review, their further
// messages on the same channel are added to the same row instead of filling the queue with repeats.
// Returns { result: 'added' | 'merged' | 'duplicate', id } (id of the queue row, absent for a duplicate).
export async function addIntake(tenantId, m) {
  const item = { channel: m.channel, name: clip(m.name, 160), phone: clip(m.phone, 40), email: clip(m.email, 160)?.toLowerCase() || null,
    body: clip(m.body, 5000), label: clip(m.source_label, 300), url: clip(m.source_url, 1000), sender: clip(m.sender_key, 200), ext: clip(m.external_id, 300) };
  return withTenant(tenantId, async (q) => {
    if (item.ext) {
      const first = await q('INSERT INTO intake_seen (tenant_id, channel, external_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [tenantId, item.channel, item.ext]);
      if (!first.rowCount) return { result: 'duplicate' };
    }
    if (item.sender) {
      const merged = await q(
        `UPDATE intake_items SET body = left(concat_ws(E'\\n\\n', body, $3::text), 8000), messages = messages + 1, updated_at = now(), external_id = COALESCE($4, external_id),
                source_label = COALESCE($5, source_label), source_url = COALESCE($6, source_url), name = COALESCE(name, $7), phone = COALESCE(phone, $8), email = COALESCE(email, $9)
          WHERE channel = $1 AND sender_key = $2 AND status = 'new' RETURNING id`,
        [item.channel, item.sender, item.body, item.ext, item.label, item.url, item.name, item.phone, item.email]);
      if (merged.rowCount) return { result: 'merged', id: merged.rows[0].id };
    }
    const added = await q(
      `INSERT INTO intake_items (tenant_id, channel, name, phone, email, body, source_label, source_url, sender_key, external_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [tenantId, item.channel, item.name, item.phone, item.email, item.body, item.label, item.url, item.sender, item.ext]);
    return { result: 'added', id: added.rows[0].id };
  });
}

// Which lead source a channel counts as in reports.
export const CHANNEL_SOURCE = { email: 'email', facebook_comment: 'facebook', facebook_lead: 'facebook', instagram_comment: 'instagram', instagram_lead: 'instagram', messenger: 'facebook', instagram_message: 'instagram', api: 'website' };

// Keeps the files that came with a message. Names from the sender are only labels: the stored path is random.
// Programs, scripts, installers and shortcuts are never kept: a sales inbox has no use for them and they are how malware travels.
const RISKY = /\.(exe|msi|msix|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|ps1|psm1|hta|jar|lnk|reg|dll|sys|iso|img|vhd|apk|app|dmg|pkg|sh|bash|py|php|html?|svg|xhtml|docm|xlsm|pptm|dotm|xlam)$/i;
const MAX_FILES = 10; const MAX_FILE_BYTES = 15 * 1024 * 1024;
export async function saveIntakeFiles(tenantId, itemId, files) {
  let saved = 0;
  for (const f of files.slice(0, MAX_FILES)) {
    if (!Buffer.isBuffer(f.content) || !f.content.length || f.content.length > MAX_FILE_BYTES) continue;
    if (RISKY.test(f.filename || '')) { console.warn(`intake: refused attachment type ${String(f.filename).split('.').pop().toLowerCase()}`); continue; }
    const rel = path.join(tenantId, crypto.randomUUID());
    await fs.promises.mkdir(path.join(MEDIA_DIR, tenantId), { recursive: true });
    await fs.promises.writeFile(path.join(MEDIA_DIR, rel), f.content);
    await withTenant(tenantId, (q) => q('INSERT INTO intake_files (tenant_id, item_id, name, mime, size, path) VALUES ($1,$2,$3,$4,$5,$6)',
      [tenantId, itemId, (f.filename || 'file').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200), (f.contentType || '').slice(0, 100) || null, f.content.length, rel]));
    saved += 1;
  }
  return saved;
}
