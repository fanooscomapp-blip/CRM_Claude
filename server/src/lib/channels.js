// Whether the Meta channels are offered to every company. Until Meta approves the app for the public, connecting
// fails for companies outside the platform's own team, so the platform keeps them marked "coming soon".
// A company that is already connected keeps working either way.
import { systemQuery } from '../db/index.js';

const TABLE = { whatsapp: 'whatsapp_connections', meta: 'meta_pages' };
// ig_comments and messages are sources inside a connected Page; they stay "coming soon" until Meta grants their permissions.
export const channelSettings = async () => ({ whatsapp: false, meta: false, ig_comments: false, messages: false, ...((await systemQuery("SELECT value FROM platform_settings WHERE key = 'channels'")).rows[0]?.value || {}) });
export async function channelAvailable(q, channel) {
  if ((await channelSettings())[channel]) return true;
  return (await q(`SELECT 1 FROM ${TABLE[channel]} LIMIT 1`)).rowCount > 0;
}
