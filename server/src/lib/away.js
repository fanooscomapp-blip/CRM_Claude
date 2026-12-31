// Reply outside working hours. Each WhatsApp number has its own schedule (days, hours, time zone, holidays),
// waiting time and message. A customer who writes while the number is closed gets the message once per closed
// period, unless someone answered them first.
import { systemQuery, withTenant } from '../db/index.js';
import { decrypt } from './crypto.js';
import { graph, waRecipient, numberLimit, OVER_LIMIT } from './whatsapp.js';

const formatters = new Map();
const formatter = (tz) => {
  if (!formatters.has(tz)) formatters.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  return formatters.get(tz);
};
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export const validZone = (tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

// The calendar day, weekday and minute of the day at that moment, on the number's own clock.
function local(tz, at) {
  const p = Object.fromEntries(formatter(tz).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, dow: DOW[p.weekday], minutes: Number(p.hour) * 60 + Number(p.minute) };
}
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

// Is the number inside its working hours at that moment?
export function isOpen(a, at = new Date()) {
  const now = local(a.tz, at);
  if ((a.holidays || []).includes(now.day)) return false;
  return (a.days || []).includes(now.dow) && now.minutes >= minutes(a.from) && now.minutes < minutes(a.to);
}

// When the current closed period began (to the quarter hour), looking back two weeks at most.
export function closedSince(a, at = new Date()) {
  const step = 15 * 60e3;
  for (let t = at.getTime() - step, i = 0; i < 14 * 96; i += 1, t -= step) if (isOpen(a, new Date(t))) return new Date(t + step);
  return new Date(at.getTime() - 14 * 24 * 3600e3);
}

const active = (a) => Boolean(a && a.enabled && a.message && a.tz && validZone(a.tz));

// A customer just wrote on this chat. If the number is closed and they have not had the reply in this closed
// period, set it to go out after the waiting time. Returns true when a reply was planned.
export async function planAway(q, connectionId, conversationId, at = new Date()) {
  const a = (await q('SELECT away FROM whatsapp_connections WHERE id = $1', [connectionId])).rows[0]?.away;
  if (!active(a) || isOpen(a, at)) return false;
  const r = await q(
    `UPDATE conversations SET away_due_at = $2::timestamptz + make_interval(mins => $3)
      WHERE id = $1 AND away_due_at IS NULL AND (away_sent_at IS NULL OR away_sent_at < $4)`,
    [conversationId, at, Math.max(0, Number(a.delay) || 0), closedSince(a, at)]);
  return r.rowCount > 0;
}

// Send the replies whose waiting time has passed. Each chat is claimed first, so two runs never send twice.
export async function sendDueAway(at = new Date()) {
  const due = (await systemQuery('SELECT id, tenant_id FROM conversations WHERE away_due_at <= $1 ORDER BY away_due_at LIMIT 50', [at])).rows;
  let sent = 0;
  for (const d of due) {
    try {
      const job = await withTenant(d.tenant_id, async (q) => {
        const cv = (await q(
          `UPDATE conversations cv SET away_due_at = NULL FROM conversations old
            WHERE cv.id = $1 AND old.id = cv.id AND old.away_due_at <= $2 RETURNING cv.id, cv.connection_id, cv.contact_id, cv.last_inbound_at, old.away_due_at AS due`, [d.id, at])).rows[0];
        if (!cv) return null;
        const w = (await q(`SELECT w.phone_number_id, w.token_enc, w.away, ${OVER_LIMIT(await numberLimit(q))} AS over FROM whatsapp_connections w WHERE w.id = $1`, [cv.connection_id])).rows[0];
        if (!w?.token_enc || w.over || !active(w.away) || isOpen(w.away, at)) return null; // switched off, or the day has started meanwhile
        const contact = (await q('SELECT phone, wa_user_id, wa_ignored FROM contacts WHERE id = $1', [cv.contact_id])).rows[0];
        if (!contact || contact.wa_ignored) return null;
        // Someone answered while the reply was waiting (from the CRM or from the phone app): nothing to add.
        const since = new Date(new Date(cv.due).getTime() - (Math.max(0, Number(w.away.delay) || 0) * 60e3) - 1000);
        if ((await q("SELECT 1 FROM messages WHERE conversation_id = $1 AND direction = 'out' AND created_at >= $2 LIMIT 1", [cv.id, since])).rowCount) return null;
        if (!cv.last_inbound_at || at.getTime() - new Date(cv.last_inbound_at).getTime() > 24 * 3600e3) return null; // outside Meta's reply window
        const address = waRecipient(contact);
        return address ? { id: cv.id, phoneNumberId: w.phone_number_id, token: decrypt(w.token_enc), address, text: String(w.away.message).slice(0, 4096) } : null;
      });
      if (!job) continue;
      const out = await graph(`${job.phoneNumberId}/messages`, { token: job.token, method: 'POST', body: { messaging_product: 'whatsapp', ...job.address, type: 'text', text: { body: job.text } } });
      await withTenant(d.tenant_id, async (q) => {
        await q(`INSERT INTO messages (tenant_id, conversation_id, direction, source, wa_id, type, body, status, auto) VALUES ($1,$2,'out','api',$3,'text',$4,'sent',true)`,
          [d.tenant_id, job.id, out.messages?.[0]?.id || null, job.text]);
        // The chat stays unread: the customer is still waiting for a person.
        await q('UPDATE conversations SET last_message_at = now(), last_preview = $2, away_sent_at = $3 WHERE id = $1', [job.id, job.text.slice(0, 120), at]);
      });
      sent += 1;
    } catch (err) { console.warn(`away reply failed for conversation ${d.id}: ${err.message}`); }
  }
  return sent;
}

export function startAway() {
  const tick = () => sendDueAway().catch((err) => console.error('away replies failed:', err.message));
  setInterval(tick, 30 * 1000).unref();
}
