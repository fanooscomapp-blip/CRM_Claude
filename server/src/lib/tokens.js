import crypto from 'node:crypto';
import { systemQuery } from '../db/index.js';
import { config } from './config.js';
import { sendMail } from './mailer.js';

export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const baseUrl = (req) => config.publicUrl || `${req.protocol}://${req.get('host')}`;

const TEXT = {
  reset: {
    ar: (link) => ({ subject: 'إعادة تعيين كلمة المرور', text: `استخدم هذا الرابط لاختيار كلمة مرور جديدة (صالح لمدة ساعة):\n\n${link}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.` }),
    en: (link) => ({ subject: 'Reset your password', text: `Use this link to choose a new password (valid for one hour):\n\n${link}\n\nIf you did not ask for this, ignore this email.` }),
  },
  invite: {
    ar: (link, company) => ({ subject: `دعوة للانضمام إلى ${company}`, text: `تمت دعوتك للانضمام إلى ${company}.\n\nافتح الرابط لاختيار كلمة المرور وتفعيل حسابك (صالح لمدة 7 أيام):\n\n${link}` }),
    en: (link, company) => ({ subject: `You are invited to join ${company}`, text: `You have been invited to join ${company}.\n\nOpen this link to choose your password and activate your account (valid for 7 days):\n\n${link}` }),
  },
};

// Creates a single-use link (only its hash is stored) and emails it.
// Returns { sent, link } - the link is for the caller to show only when email could not be sent.
export async function issueLink(req, { userId, email, kind, lang = 'ar', company = '' }) {
  const token = crypto.randomBytes(32).toString('hex');
  await systemQuery('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
  await systemQuery(
    `INSERT INTO password_resets (user_id, token_hash, kind, expires_at) VALUES ($1, $2, $3, now() + $4::interval)`,
    [userId, sha256(token), kind, kind === 'invite' ? '7 days' : '1 hour']);
  const link = `${baseUrl(req)}/?${kind}=${token}`;
  let sent = false;
  try { sent = await sendMail({ to: email, ...TEXT[kind][lang === 'en' ? 'en' : 'ar'](link, company) }); }
  catch (err) { console.error(`${kind} email failed:`, err.message); }
  return { sent, link };
}
