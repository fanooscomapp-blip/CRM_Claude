// The review queue's single way in: every channel (email now; comments and ad forms next) hands its message here.
import { withTenant } from '../db/index.js';

const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

// Stores one incoming message for a company. While a person is still waiting for review, their further
// messages on the same channel are added to the same row instead of filling the queue with repeats.
// Returns 'added', 'merged' or 'duplicate'.
export async function addIntake(tenantId, m) {
  const item = { channel: m.channel, name: clip(m.name, 160), phone: clip(m.phone, 40), email: clip(m.email, 160)?.toLowerCase() || null,
    body: clip(m.body, 5000), label: clip(m.source_label, 300), url: clip(m.source_url, 1000), sender: clip(m.sender_key, 200), ext: clip(m.external_id, 300) };
  return withTenant(tenantId, async (q) => {
    if (item.ext) {
      const first = await q('INSERT INTO intake_seen (tenant_id, channel, external_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [tenantId, item.channel, item.ext]);
      if (!first.rowCount) return 'duplicate';
    }
    if (item.sender) {
      const merged = await q(
        `UPDATE intake_items SET body = left(concat_ws(E'\\n\\n', body, $3::text), 8000), messages = messages + 1, updated_at = now(), external_id = COALESCE($4, external_id),
                source_label = COALESCE($5, source_label), source_url = COALESCE($6, source_url), name = COALESCE(name, $7), phone = COALESCE(phone, $8), email = COALESCE(email, $9)
          WHERE channel = $1 AND sender_key = $2 AND status = 'new'`,
        [item.channel, item.sender, item.body, item.ext, item.label, item.url, item.name, item.phone, item.email]);
      if (merged.rowCount) return 'merged';
    }
    await q(
      `INSERT INTO intake_items (tenant_id, channel, name, phone, email, body, source_label, source_url, sender_key, external_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [tenantId, item.channel, item.name, item.phone, item.email, item.body, item.label, item.url, item.sender, item.ext]);
    return 'added';
  });
}

// Which lead source a channel counts as in reports.
export const CHANNEL_SOURCE = { email: 'email', facebook_comment: 'facebook', facebook_lead: 'facebook', instagram_comment: 'instagram', instagram_lead: 'instagram', api: 'website' };
