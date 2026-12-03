import pg from 'pg';
import { config } from '../lib/config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

// Platform-level query (login, signup, webhooks). Bypasses tenant isolation - use sparingly.
export const systemQuery = (text, params) => pool.query(text, params);

// Run fn inside a transaction that can only see one tenant's rows (enforced by Postgres RLS).
export async function withTenant(tenantId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await client.query('SET LOCAL ROLE crm_app');
    const result = await fn((text, params) => client.query(text, params));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
