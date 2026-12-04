// Receives email for the inbound domain. There are no mailboxes: each company has a private address
// (leads-<code>@<domain>) that it forwards its own mail to, and every message accepted here becomes a row
// in that company's review queue. Off unless INBOUND_EMAIL_DOMAIN is set.
import { randomBytes } from 'node:crypto';
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { systemQuery, withTenant } from '../db/index.js';
import { saveIntakeFiles } from './intake.js';
import { deliver } from './intake-pipeline.js';

export const inboundDomain = () => (process.env.INBOUND_EMAIL_DOMAIN || '').trim().toLowerCase();
export const DEFAULT_EMAIL_INTAKE = { enabled: true, subject_filter: '', mode: 'review' };

// The company's code, created the first time it is asked for. Lowercase letters and digits, unguessable.
export async function inboundCode(tenantId) {
  const cur = (await systemQuery('SELECT inbound_code FROM tenants WHERE id = $1', [tenantId])).rows[0];
  if (cur?.inbound_code) return cur.inbound_code;
  const code = randomBytes(8).toString('hex').slice(0, 12);
  const set = await systemQuery('UPDATE tenants SET inbound_code = $2 WHERE id = $1 AND inbound_code IS NULL RETURNING inbound_code', [tenantId, code]);
  return set.rows[0]?.inbound_code || (await systemQuery('SELECT inbound_code FROM tenants WHERE id = $1', [tenantId])).rows[0].inbound_code;
}

const tenantFor = async (address) => {
  const m = /^leads-([a-z0-9]{6,32})@(.+)$/.exec((address || '').toLowerCase());
  if (!m || m[2] !== inboundDomain()) return null;
  return (await systemQuery("SELECT id FROM tenants WHERE inbound_code = $1 AND status = 'active'", [m[1]])).rows[0]?.id || null;
};

// One received message for one company: applies that company's settings and files it for review.
export async function fileEmail(tenantId, mail) {
  const cfg = await withTenant(tenantId, async (q) => ({ ...DEFAULT_EMAIL_INTAKE, ...((await q("SELECT value FROM tenant_settings WHERE key = 'email_intake'")).rows[0]?.value || {}) }));
  if (!cfg.enabled) return 'off';
  const subject = (mail.subject || '').trim();
  if (cfg.subject_filter && !subject.toLowerCase().includes(cfg.subject_filter.toLowerCase())) return 'filtered';
  // Automatic replies and bounces are not people asking for something.
  const auto = String(mail.headers?.get?.('auto-submitted') || '').toLowerCase();
  if (auto && auto !== 'no') return 'automatic';
  const from = mail.replyTo?.value?.[0] || mail.from?.value?.[0];
  if (!from?.address) return 'no sender';
  const text = (mail.text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  const out = await deliver(tenantId, cfg.mode, { channel: 'email', name: from.name || from.address.split('@')[0], email: from.address, body: text, source_label: subject,
    sender_key: from.address.toLowerCase(), external_id: mail.messageId });
  // Real attachments only: pictures embedded in the message body (signatures, logos) are left out.
  const files = (mail.attachments || []).filter((a) => !a.related);
  if (out.id && files.length) await saveIntakeFiles(tenantId, out.id, files);
  return out.result;
}

export function startInboundMail() {
  if (!inboundDomain()) return null;
  const port = Number(process.env.INBOUND_SMTP_PORT || 2525);
  const server = new SMTPServer({
    name: inboundDomain(), banner: 'inbound', authOptional: true, disabledCommands: ['AUTH', 'STARTTLS'], size: 25 * 1024 * 1024, maxClients: 30,
    // Mail for an address that is not a company's is refused at the door, so nothing is stored for strangers.
    async onRcptTo(address, session, cb) {
      try {
        const id = await tenantFor(address.address);
        if (!id) return cb(Object.assign(new Error('No such address'), { responseCode: 550 }));
        (session.tenants ||= new Set()).add(id);
        cb();
      } catch { cb(Object.assign(new Error('Try again later'), { responseCode: 451 })); }
    },
    async onData(stream, session, cb) {
      try {
        const mail = await simpleParser(stream, { skipImageLinks: true, skipTextToHtml: true });
        if (stream.sizeExceeded) return cb(Object.assign(new Error('Message too large'), { responseCode: 552 }));
        for (const id of session.tenants || []) console.log(`inbound mail: ${await fileEmail(id, mail)}`);
        cb();
      } catch (err) { console.warn(`inbound mail failed: ${err.message}`); cb(Object.assign(new Error('Try again later'), { responseCode: 451 })); }
    },
  });
  server.on('error', (err) => console.warn(`inbound mail server: ${err.message}`));
  server.listen(port, () => console.log(`Inbound mail for @${inboundDomain()} on :${port}`));
  return server;
}
