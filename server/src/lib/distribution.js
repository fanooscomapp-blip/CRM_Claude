// Automatic lead distribution. `q` must be a tenant-scoped runner.
//
// Settings (tenant_settings key 'distribution'):
//   mode:    'manual' - new leads stay unassigned for an admin/manager to hand out
//            'auto'   - each new lead goes to the next available person
//   method:  'round_robin' - strict turns: whoever received a lead longest ago is next
//            'least_open'  - whoever currently holds the fewest open deals
//   pool:    user ids taking part (empty = every active user)
//   by_source: { <source>: [user ids] } - a separate pool for a source (e.g. whatsapp), optional
export const DEFAULT_DISTRIBUTION = { mode: 'manual', method: 'round_robin', pool: [], by_source: {} };

export async function getDistribution(q) {
  const v = (await q("SELECT value FROM tenant_settings WHERE key = 'distribution'")).rows[0]?.value;
  return { ...DEFAULT_DISTRIBUTION, ...(v || {}) };
}

// People who can receive a lead right now: active, signed up, switched to available, and not on leave today.
export const AVAILABLE_SQL = `u.is_active AND NOT u.invite_pending AND u.is_available
  AND NOT EXISTS (SELECT 1 FROM user_leaves lv WHERE lv.user_id = u.id AND CURRENT_DATE BETWEEN lv.starts_on AND lv.ends_on)`;

// Returns the user id that should own a lead arriving from `source`, or null to leave it unassigned.
export async function pickOwner(q, source) {
  const cfg = await getDistribution(q);
  if (cfg.mode !== 'auto') return null;
  const sourcePool = cfg.by_source?.[source];
  const pool = Array.isArray(sourcePool) && sourcePool.length ? sourcePool : cfg.pool || [];
  const order = cfg.method === 'least_open'
    ? `(SELECT count(*) FROM leads l JOIN stages s ON s.id = l.stage_id WHERE l.owner_id = u.id AND s.kind = 'open'), u.last_distributed_at NULLS FIRST, u.created_at`
    : 'u.last_distributed_at NULLS FIRST, u.created_at';
  // FOR UPDATE: two leads arriving together cannot both take the same turn.
  const row = (await q(
    `SELECT u.id FROM users u
      WHERE ${AVAILABLE_SQL} AND (cardinality($1::uuid[]) = 0 OR u.id = ANY($1))
      ORDER BY ${order} LIMIT 1 FOR UPDATE OF u SKIP LOCKED`, [pool])).rows[0];
  if (!row) return null;
  await q('UPDATE users SET last_distributed_at = clock_timestamp() WHERE id = $1', [row.id]);
  return row.id;
}
