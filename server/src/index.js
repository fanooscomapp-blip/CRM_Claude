import { config } from './lib/config.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';
import { startReminders } from './lib/reminders.js';
import { startAway } from './lib/away.js';
import { startBackupWatch } from './lib/backups.js';
import { startInboundMail } from './lib/inbound-mail.js';

await migrate();
createApp().listen(config.port, () => console.log(`CRM listening on :${config.port}`));
startReminders();
startAway();
startBackupWatch();
startInboundMail();
