import { t } from '../lib/i18n.js';

// Renders a company's custom fields for one entity. `values` is { fieldId: value }.
export default function CustomFields({ fields, values, onChange, disabled }) {
  if (!fields.length) return null;
  const set = (id, v) => onChange({ ...values, [id]: v });
  return (
    <>
      <div className="form-section">{t('lead.custom')}</div>
      <div className="custom-grid">
        {fields.map((f) => {
          const v = values[f.id] ?? '';
          if (f.type === 'checkbox') {
            return <label key={f.id} className="check"><input type="checkbox" disabled={disabled} checked={v === true} onChange={(e) => set(f.id, e.target.checked)} />{f.label}</label>;
          }
          return (
            <label key={f.id}>{f.label}
              {f.type === 'select' ? (
                <select disabled={disabled} value={v} onChange={(e) => set(f.id, e.target.value || null)}>
                  <option value="">—</option>
                  {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input disabled={disabled} dir={f.type === 'text' ? undefined : 'ltr'} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  value={v} onChange={(e) => set(f.id, e.target.value === '' ? null : e.target.value)} />
              )}
            </label>
          );
        })}
      </div>
    </>
  );
}
