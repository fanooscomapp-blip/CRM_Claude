// Where an incoming message goes: the review queue, or straight into the pipeline as a deal. Each company
// chooses per source. Kept apart from intake.js because creating a deal needs the deal-creation code.
import { systemQuery, withTenant } from '../db/index.js';
import { addIntake, CHANNEL_SOURCE } from './intake.js';
import { assertLeadSlot } from './limits.js';
import { findOrCreateContact } from './contacts.js';
import { pickOwner } from './distribution.js';
import { insertLead } from '../routes/crm.js';

// Returns { result, id } where id is the review-queue row that records the message (also when it became a deal).
// result: 'added' | 'merged' (waiting for review), 'lead' (new deal), 'note' (added to that person's existing deal), 'duplicate'.
export async function deliver(tenantId, mode, m) {
  if (mode !== 'pipeline' || !m.name) return addIntake(tenantId, m); // a deal needs at least a name
  try {
    return await withTenant(tenantId, async (q) => {
      if (m.external_id) {
        const first = await q('INSERT INTO intake_seen (tenant_id, channel, external_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [tenantId, m.channel, String(m.external_id).slice(0, 300)]);
        if (!first.rowCount) return { result: 'duplicate' };
      }
      const note = [m.source_label, m.source_url, m.body].filter(Boolean).join('\n\n').slice(0, 5000);
      // The same person again: their message joins the deal their earlier one became, as long as that deal is still open.
      const prior = m.sender_key ? (await q(
        `SELECT i.id, i.lead_id FROM intake_items i JOIN leads l ON l.id = i.lead_id JOIN stages s ON s.id = l.stage_id
          WHERE i.channel = $1 AND i.sender_key = $2 AND s.kind = 'open' ORDER BY i.updated_at DESC LIMIT 1`, [m.channel, String(m.sender_key)])).rows[0] : null;
      if (prior) {
        if (note) await q("INSERT INTO activities (tenant_id, lead_id, type, body) VALUES ($1,$2,'note',$3)", [tenantId, prior.lead_id, note]);
        await q("UPDATE intake_items SET messages = messages + 1, updated_at = now(), body = left(concat_ws(E'\\n\\n', body, $2::text), 8000) WHERE id = $1", [prior.id, m.body || null]);
        return { result: 'note', id: prior.id };
      }
      await assertLeadSlot(q);
      const req = { user: { tenant_id: tenantId, id: null } }; // created by the system, not by a user
      const source = CHANNEL_SOURCE[m.channel];
      const contact = await findOrCreateContact(q, req, { name: m.name, phone: m.phone, email: m.email, company: m.company });
      const leadId = await insertLead(q, req, contact.id, m.name, { title: m.title || null, source }, await pickOwner(q, source));
      await q('UPDATE leads SET source_detail = $2, source_url = $3 WHERE id = $1', [leadId, m.source_label || null, m.source_url || null]);
      if (note) await q("INSERT INTO activities (tenant_id, lead_id, type, body) VALUES ($1,$2,'note',$3)", [tenantId, leadId, note]);
      const item = await q(
        `INSERT INTO intake_items (tenant_id, channel, status, name, phone, email, body, source_label, source_url, sender_key, external_id, lead_id, handled_at)
         VALUES ($1,$2,'converted',$3,$4,$5,$6,$7,$8,$9,$10,$11, now()) RETURNING id`,
        [tenantId, m.channel, m.name, m.phone || null, m.email || null, m.body || null, m.source_label || null, m.source_url || null, m.sender_key ? String(m.sender_key) : null, m.external_id ? String(m.external_id) : null, leadId]);
      return { result: 'lead', id: item.rows[0].id };
    });
  } catch (err) {
    // A full plan, a missing pipeline or anything else must not lose the person: they wait for review instead.
    console.warn(`intake to pipeline failed, sent to review: ${err.message}`);
    if (m.external_id) await systemQuery('DELETE FROM intake_seen WHERE tenant_id = $1 AND channel = $2 AND external_id = $3', [tenantId, m.channel, String(m.external_id)]);
    return addIntake(tenantId, m);
  }
}
