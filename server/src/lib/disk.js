import fs from 'node:fs';
import path from 'node:path';
import { systemQuery } from '../db/index.js';
import { sendMail } from './mailer.js';
import { config } from './config.js';
import { MEDIA_DIR } from './media.js';

// How full the server's disk is. The database, the stored files and the local backups all live on
// it, and a full disk stops the database - so the super admin sees it and is emailed in good time.
export const LOW = 20; // percent free
export const CRITICAL = 10;
export const levelOf = (freePct) => (freePct < CRITICAL ? 'critical' : freePct < LOW ? 'low' : 'ok');

export async function diskStatus() {
  // The media folder is a volume on the host's disk; measure there, or the root when it is absent.
  let st;
  try { st = await fs.promises.statfs(path.dirname(MEDIA_DIR)); } catch { st = await fs.promises.statfs('/'); }
  const total = Number(st.blocks) * Number(st.bsize);
  const free = Number(st.bavail) * Number(st.bsize);
  const freePct = total ? Math.round((free / total) * 1000) / 10 : 100;
  const dbBytes = Number((await systemQuery('SELECT pg_database_size(current_database()) AS n')).rows[0].n);
  return { total, free, free_pct: freePct, level: levelOf(freePct), db_bytes: dbBytes };
}

const gb = (n) => `${(n / 1e9).toFixed(1)} GB`;

// An email when free space falls under 20%, again when it falls under 10%, then a reminder:
// daily while almost full, weekly while only low. Clears when there is room again.
export async function watchDisk(st) {
  const d = st || await diskStatus();
  const marker = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'disk_alert'")).rows[0]?.value;
  if (d.level === 'ok') {
    if (marker) await systemQuery("DELETE FROM platform_settings WHERE key = 'disk_alert'");
    return false;
  }
  const age = marker?.at ? Date.now() - new Date(marker.at).getTime() : Infinity;
  const worse = marker?.level === 'low' && d.level === 'critical';
  if (!worse && age < (d.level === 'critical' ? 1 : 7) * 24 * 3600 * 1000) return false;
  const admins = (await systemQuery('SELECT email FROM platform_admins')).rows.map((r) => r.email);
  const critical = d.level === 'critical';
  const text = [
    critical ? 'السيرفر شبه ممتلئ. إذا امتلأ القرص تتوقف قاعدة البيانات والنظام.' : 'المساحة المتبقية على السيرفر أقل من 20%.',
    `المتبقي: ${gb(d.free)} من ${gb(d.total)} (${d.free_pct}%)`,
    `حجم قاعدة البيانات: ${gb(d.db_bytes)}`,
    'الحل: كبّر القرص من مزود السيرفر، أو قلّل حجم المكتبة المسموح للشركات.',
    '',
    critical ? 'The server is almost full. A full disk stops the database and the system.' : 'Less than 20% of the server disk is free.',
    `Free: ${gb(d.free)} of ${gb(d.total)} (${d.free_pct}%)`,
    `Database size: ${gb(d.db_bytes)}`,
    'What to do: enlarge the disk at your server provider, or lower the library size companies are allowed.',
    '',
    `${config.publicUrl}/`,
  ].join('\n');
  let sent = false;
  for (const to of admins) {
    await sendMail({ to, subject: critical ? 'عاجل: السيرفر شبه ممتلئ · Server almost full' : 'تنبيه: مساحة السيرفر تقلّ · Server disk running low', text })
      .then((ok) => { sent = sent || ok; }).catch((err) => console.warn(`disk alert mail failed: ${err.message}`));
  }
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('disk_alert', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ at: new Date().toISOString(), level: d.level, sent })]);
  return sent;
}
