// Validates custom field values against the tenant's field definitions.
// Unknown ids are dropped; a value that does not fit its type is stored as null.
export async function sanitizeCustom(q, entity, input) {
  if (!input || typeof input !== 'object') return null;
  const { rows } = await q('SELECT id, type, options FROM custom_fields WHERE entity = $1', [entity]);
  const out = {};
  for (const f of rows) {
    if (!(f.id in input)) continue;
    const v = input[f.id];
    if (v === null || v === '') { out[f.id] = null; continue; }
    if (f.type === 'text') out[f.id] = String(v).slice(0, 500);
    else if (f.type === 'number') out[f.id] = Number.isFinite(Number(v)) ? Number(v) : null;
    else if (f.type === 'date') out[f.id] = /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null;
    else if (f.type === 'checkbox') out[f.id] = v === true || v === 'true';
    else if (f.type === 'select') out[f.id] = f.options.includes(String(v)) ? String(v) : null;
  }
  return out;
}
