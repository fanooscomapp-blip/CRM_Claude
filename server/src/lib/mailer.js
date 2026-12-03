import nodemailer from 'nodemailer';
import { config } from './config.js';

// SMTP_HOST=test keeps messages in memory (used by the automated tests).
export const outbox = [];
export const mailConfigured = () => Boolean(config.smtp.host);

let transport;
const getTransport = () => {
  if (!transport) {
    transport = config.smtp.host === 'test'
      ? nodemailer.createTransport({ jsonTransport: true })
      : nodemailer.createTransport({
        host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
        auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      });
  }
  return transport;
};

export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) { console.warn('Email not sent: SMTP is not configured (set SMTP_HOST etc. in .env)'); return false; }
  await getTransport().sendMail({ from: config.smtp.from, to, subject, text });
  if (config.smtp.host === 'test') outbox.push({ to, subject, text });
  return true;
}
