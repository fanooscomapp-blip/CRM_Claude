import { config } from './lib/config.js';
import { migrate } from './db/migrate.js';
import { createApp } from './app.js';

await migrate();
createApp().listen(config.port, () => console.log(`CRM listening on :${config.port}`));
