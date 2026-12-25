import { systemQuery } from '../db/index.js';
import { sendMail } from './mailer.js';
import { config } from './config.js';
import { watchDisk } from './disk.js';

// Off-server backups are taken by the "offsite" container (deploy/offsite/offsite.sh), which writes
// one row per run into backup_runs. Here we only read them: the status the super admin sees, and an
// email when a day passes without a good backup - which also catches the container being down.
const LATE_HOURS = 26; // daily, plus room for a slow run

export async function backupStatus() {
  const { rows } = await systemQuery('SELECT name, started_at, finished_at, ok, db_bytes, media_bytes, error FROM backup_runs ORDER BY id DESC LIMIT 7');
  const runs = rows.map((r) => ({ ...r, db_bytes: Number(r.db_bytes), media_bytes: Number(r.media_bytes) }));
  if (!runs.length) return { state: 'off', last_ok: null, last_error: null, runs };
  const lastOk = (await systemQuery('SELECT name, finished_at, db_bytes, media_bytes FROM backup_runs WHERE ok ORDER BY id DESC LIMIT 1')).rows[0] || null;
  const fresh = lastOk && Date.now() - new Date(lastOk.finished_at).getTime() < LATE_HOURS * 3600 * 1000;
  return {
    state: fresh ? 'ok' : 'problem',
    last_ok: lastOk && { ...lastOk, db_bytes: Number(lastOk.db_bytes), media_bytes: Number(lastOk.media_bytes) },
    // The newest run's reason, when the newest run is the one that failed.
    last_error: runs[0].ok ? null : runs[0].error || 'failed',
    runs,
  };
}

// One email a day while there is a problem; the marker clears when backups are good again.
export async function watchBackups() {
  const st = await backupStatus();
  const marker = (await systemQuery("SELECT value FROM platform_settings WHERE key = 'backup_alert'")).rows[0]?.value;
  if (st.state !== 'problem') {
    if (marker) await systemQuery("DELETE FROM platform_settings WHERE key = 'backup_alert'");
    return false;
  }
  if (marker?.at && Date.now() - new Date(marker.at).getTime() < 24 * 3600 * 1000) return false;
  const admins = (await systemQuery('SELECT email FROM platform_admins')).rows.map((r) => r.email);
  const when = st.last_ok ? new Date(st.last_ok.finished_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : null;
  const text = [
    'النسخ الاحتياطي خارج السيرفر لم ينجح منذ أكثر من يوم.',
    when ? `آخر نسخة ناجحة: ${when}` : 'لا توجد أي نسخة ناجحة حتى الآن.',
    st.last_error ? `السبب المسجل: ${st.last_error}` : 'لم تُسجَّل أي محاولة حديثة: قد تكون حاوية النسخ متوقفة.',
    '',
    'The off-server backup has not succeeded for more than a day.',
    when ? `Last good backup: ${when}` : 'There is no good backup yet.',
    st.last_error ? `Recorded reason: ${st.last_error}` : 'No recent attempt was recorded: the backup container may be stopped.',
    '',
    `${config.publicUrl}/`,
  ].join('\n');
  let sent = false;
  for (const to of admins) {
    await sendMail({ to, subject: 'تنبيه: النسخ الاحتياطي متوقف · Backup alert', text }).then((ok) => { sent = sent || ok; }).catch((err) => console.warn(`backup alert mail failed: ${err.message}`));
  }
  await systemQuery(`INSERT INTO platform_settings (key, value) VALUES ('backup_alert', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ at: new Date().toISOString(), sent })]);
  return sent;
}

export function startBackupWatch() {
  const tick = () => {
    watchBackups().catch((err) => console.error('backup watch failed:', err.message));
    watchDisk().catch((err) => console.error('disk watch failed:', err.message));
  };
  setTimeout(tick, 5 * 60 * 1000).unref(); // not at boot: the backup container starts at the same time
  setInterval(tick, 30 * 60 * 1000).unref();
}
