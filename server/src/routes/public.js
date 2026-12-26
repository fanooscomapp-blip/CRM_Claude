// What a visitor may see before signing up: the plans offered and how signup works. No session, no company data.
import { Router } from 'express';
import { systemQuery } from '../db/index.js';
import { captchaSettings } from '../lib/captcha.js';
import { channelSettings } from '../lib/channels.js';

const router = Router();

// The platform's support WhatsApp number, shown as a floating button. Empty = no button.
export const supportSettings = async () => ({ whatsapp: '', pixel: '', ...((await systemQuery("SELECT value FROM platform_settings WHERE key = 'support'")).rows[0]?.value || {}) });
router.get('/support', async (_req, res) => { const s = await supportSettings(); res.json({ whatsapp: s.whatsapp || '', pixel: s.pixel || '' }); });

router.get('/plans', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT id, name, name_en, tagline, tagline_en, max_users, max_leads, features, price_model, prices, is_featured, trial_days
       FROM plans WHERE is_public ORDER BY sort_order, created_at`);
  const mode = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'signup'")).rows[0]?.value?.mode || 'trial';
  const captcha = await captchaSettings();
  const ch = await channelSettings(); // lets the landing page mark a channel "coming soon" instead of promising it
  res.set('Cache-Control', 'public, max-age=60').json({ signup_mode: mode, captcha_site_key: captcha.on ? captcha.site_key : null, channels: { whatsapp: ch.whatsapp === true, meta: ch.meta === true }, plans: rows });
});

export default router;
