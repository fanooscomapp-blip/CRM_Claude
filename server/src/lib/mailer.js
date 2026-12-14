import nodemailer from 'nodemailer';
import { config } from './config.js';
import { systemQuery } from '../db/index.js';
import { decrypt } from './crypto.js';

// Email settings come from the super admin's screen (stored in the database, password encrypted);
// SMTP_* environment variables are only a fallback. SMTP_HOST=test keeps mail in memory for tests.
export const outbox = [];

export async function getSmtp() {
  const { rows } = await systemQuery("SELECT value FROM platform_settings WHERE key = 'smtp'");
  const s = rows[0]?.value;
  if (s?.host) {
    return { host: s.host, port: Number(s.port) || 587, user: s.user || '', pass: s.pass_enc ? decrypt(s.pass_enc) : '', from: s.from || s.user };
  }
  return config.smtp.host ? config.smtp : null;
}

export const mailConfigured = async () => Boolean(await getSmtp());

export async function sendMail({ to, subject, text, replyTo, attachments }) {
  const smtp = await getSmtp();
  if (!smtp) return false;
  if (smtp.host === 'test') { outbox.push({ to, subject, text, replyTo, attachments }); return true; }
  const transport = nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
  await transport.sendMail({ from: smtp.from, to, subject, text, replyTo, attachments });
  return true;
}
