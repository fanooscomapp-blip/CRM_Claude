// "Are you a person?" check on company signup (Cloudflare Turnstile). Off until the platform admin enters the keys.
import { systemQuery } from '../db/index.js';
import { decrypt } from './crypto.js';

const BASE = () => (process.env.TURNSTILE_BASE || 'https://challenges.cloudflare.com').replace(/\/$/, '');

export async function captchaSettings() {
  const v = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'captcha'")).rows[0]?.value || {};
  return { site_key: v.site_key || '', secret_enc: v.secret_enc || null, on: Boolean(v.site_key && v.secret_enc) };
}

// true = let the signup through. A wrong or missing answer is refused; if Cloudflare itself cannot be reached the
// signup is let through (and logged), so an outage there does not close registration.
export async function verifyHuman(token, ip) {
  const s = await captchaSettings();
  if (!s.on) return true;
  if (!token) return false;
  try {
    const res = await fetch(`${BASE()}/turnstile/v0/siteverify`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: decrypt(s.secret_enc), response: token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    return data.success === true;
  } catch (err) {
    console.error('captcha check unavailable:', err.message);
    return true;
  }
}
