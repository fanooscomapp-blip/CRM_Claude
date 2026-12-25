import { systemQuery } from '../db/index.js';
import { sendContractReminders } from './contracts.js';
import { sendMail } from './mailer.js';
import { config } from './config.js';

// Turns tasks that are about to be due into in-app notifications for their assignee.
// Runs across all companies with the platform connection; each notification row keeps its tenant_id.
const TYPES = { task: 'مهمة · Task', call: 'اتصال · Call', meeting: 'اجتماع · Meeting', follow_up: 'متابعة · Follow-up' };
const when = (d, tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(d));
// The time zone a company's people most likely live in, from its country: for the hour of the morning summary
// and the times written in emails.
const ZONES = { EG: 'Africa/Cairo', SA: 'Asia/Riyadh', AE: 'Asia/Dubai', KW: 'Asia/Kuwait', QA: 'Asia/Qatar', BH: 'Asia/Bahrain', OM: 'Asia/Muscat', JO: 'Asia/Amman',
  LB: 'Asia/Beirut', IQ: 'Asia/Baghdad', SY: 'Asia/Damascus', PS: 'Asia/Hebron', YE: 'Asia/Aden', LY: 'Africa/Tripoli', TN: 'Africa/Tunis', DZ: 'Africa/Algiers', MA: 'Africa/Casablanca', SD: 'Africa/Khartoum', TR: 'Europe/Istanbul' };
const zoneOf = (country) => ZONES[country] || 'Africa/Cairo';

// Turns tasks whose reminder time has come into in-app notifications for their assignee, and an email for those who
// asked for one. Runs across all companies with the platform connection; each notification row keeps its tenant_id.
export async function sendDueReminders() {
  const { rows } = await systemQuery(
    `WITH due AS (
       UPDATE tasks SET reminded_at = now()
        WHERE done_at IS NULL AND reminded_at IS NULL
          AND remind_at <= now() AND due_at > now() - interval '1 day'
       RETURNING tenant_id, assigned_to, id, lead_id, title, due_at, type),
     noted AS (
       INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, task_id, due_at)
       SELECT tenant_id, assigned_to, 'task_due', title, lead_id, id, due_at FROM due)
     SELECT d.title, d.due_at, d.type, u.email, u.email_reminders, t.country, c.name AS lead_name
       FROM due d JOIN users u ON u.id = d.assigned_to AND u.is_active JOIN tenants t ON t.id = d.tenant_id
       LEFT JOIN leads l ON l.id = d.lead_id LEFT JOIN contacts c ON c.id = l.contact_id`);
  for (const r of rows.filter((x) => x.email_reminders)) {
    sendMail({ to: r.email, subject: `⏰ ${r.title}${r.lead_name ? ` · ${r.lead_name}` : ''}`,
      text: `${TYPES[r.type] || r.type}\n${r.title}${r.lead_name ? `\n${r.lead_name}` : ''}\n${when(r.due_at, zoneOf(r.country))}\n\n${config.publicUrl}/#tasks` })
      .catch((err) => console.warn(`reminder mail failed: ${err.message}`));
  }
  return rows.length;
}

// One email a morning, to those who asked: what is late and what is today. Sent once the person's local clock passes 8.
export async function sendDigests() {
  const { rows: people } = await systemQuery(
    `SELECT u.id, u.email, u.name, t.country FROM users u JOIN tenants t ON t.id = u.tenant_id
      WHERE u.email_digest AND u.is_active AND t.status = 'active' AND (u.digest_sent_on IS NULL OR u.digest_sent_on < CURRENT_DATE + 1)`);
  let sent = 0;
  for (const p of people) {
    const tz = zoneOf(p.country);
    const local = (await systemQuery('SELECT (now() AT TIME ZONE $1)::date AS day, extract(hour FROM now() AT TIME ZONE $1)::int AS hour', [tz])).rows[0];
    if (local.hour < 8) continue;
    // Claim the day first, so two overlapping runs cannot both send.
    const claim = await systemQuery('UPDATE users SET digest_sent_on = $2 WHERE id = $1 AND (digest_sent_on IS NULL OR digest_sent_on < $2)', [p.id, local.day]);
    if (!claim.rowCount) continue;
    const { rows: tasks } = await systemQuery(
      `SELECT t.title, t.due_at, t.type, c.name AS lead_name, (t.due_at < now()) AS late
         FROM tasks t LEFT JOIN leads l ON l.id = t.lead_id LEFT JOIN contacts c ON c.id = l.contact_id
        WHERE t.assigned_to = $1 AND t.done_at IS NULL AND (t.due_at AT TIME ZONE $2)::date <= $3 AND t.due_at > now() - interval '60 days'
        ORDER BY t.due_at LIMIT 40`, [p.id, tz, local.day]);
    if (!tasks.length) continue;
    const line = (x) => `• ${when(x.due_at, tz)} — ${x.title}${x.lead_name ? ` (${x.lead_name})` : ''}`;
    const late = tasks.filter((x) => x.late); const today = tasks.filter((x) => !x.late);
    const text = [late.length ? `متأخرة · Overdue (${late.length})\n${late.map(line).join('\n')}` : '', today.length ? `اليوم · Today (${today.length})\n${today.map(line).join('\n')}` : '', `${config.publicUrl}/#tasks`].filter(Boolean).join('\n\n');
    await sendMail({ to: p.email, subject: `مهامك اليوم · Your tasks today (${tasks.length})`, text }).then(() => { sent += 1; }).catch((err) => console.warn(`digest mail failed: ${err.message}`));
  }
  return sent;
}

export function startReminders() {
  const tick = () => sendDueReminders().catch((err) => console.error('reminders failed:', err.message));
  tick();
  setInterval(tick, 60 * 1000).unref();
  // Contracts move by the day, not the minute: twice an hour is plenty.
  const slow = () => Promise.all([sendContractReminders(), sendDigests()]).catch((err) => console.error('contract reminders failed:', err.message));
  slow();
  setInterval(slow, 30 * 60 * 1000).unref();
}
