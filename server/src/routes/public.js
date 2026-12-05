// What a visitor may see before signing up: the plans offered and how signup works. No session, no company data.
import { Router } from 'express';
import { systemQuery } from '../db/index.js';
import { captchaSettings } from '../lib/captcha.js';

const router = Router();

router.get('/plans', async (_req, res) => {
  const { rows } = await systemQuery(
    `SELECT id, name, name_en, tagline, tagline_en, max_users, max_leads, features, price_model, prices, is_featured, trial_days
       FROM plans WHERE is_public ORDER BY sort_order, created_at`);
  const mode = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'signup'")).rows[0]?.value?.mode || 'trial';
  const captcha = await captchaSettings();
  res.set('Cache-Control', 'public, max-age=60').json({ signup_mode: mode, captcha_site_key: captcha.on ? captcha.site_key : null, plans: rows });
});

export default router;
