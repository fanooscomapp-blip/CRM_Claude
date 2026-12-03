// Create (or reset the password of) a platform super admin. Run on the server:
//   cd /opt/sales-crm && docker compose exec app node src/cli/create-superadmin.js you@example.com
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { pool } from '../db/index.js';

const email = (process.argv[2] || '').trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(email)) { console.error('Usage: node src/cli/create-superadmin.js <email>'); process.exit(1); }

const ask = (question) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); }; // do not echo the password
  rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
});

const password = process.env.SUPERADMIN_PASSWORD || await ask('Password (min 10 characters): ');
if (password.length < 10) { console.error('Password too short.'); process.exit(1); }

const clash = await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
if (clash.rowCount) { console.error('This email belongs to a company user. Use a different email.'); process.exit(1); }

await pool.query(
  `INSERT INTO platform_admins (name, email, password_hash) VALUES ('Super Admin', $1, $2)
   ON CONFLICT (lower(email)) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
  [email, await bcrypt.hash(password, 10)]);
console.log(`Super admin ready: ${email}`);
await pool.end();
