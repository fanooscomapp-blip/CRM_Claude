// Last resort when a platform admin has lost both the phone and the recovery codes, and no other admin can clear it:
//   docker compose exec app node src/scripts/reset-admin-mfa.js admin@example.com
// It only switches two-step sign-in off for that admin; the password still stands.
import { systemQuery, pool } from '../db/index.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email) { console.error('Usage: node src/scripts/reset-admin-mfa.js <admin email>'); process.exit(1); }
const { rows } = await systemQuery(
  "UPDATE platform_admins SET totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_hashes = '[]' WHERE lower(email) = $1 RETURNING email", [email]);
console.log(rows[0] ? `Two-step sign-in is now off for ${rows[0].email}. Sign in with the password and set it up again.` : `No platform admin with the email ${email}.`);
await pool.end();
