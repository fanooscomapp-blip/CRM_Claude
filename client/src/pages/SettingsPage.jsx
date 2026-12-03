import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';

const TYPES = ['text', 'number', 'date', 'select', 'checkbox'];
const splitOptions = (v) => v.split(/[,،]/).map((o) => o.trim()).filter(Boolean);

export default function SettingsPage() {
  const [fields, setFields] = useState([]);
  const [form, setForm] = useState({ entity: 'lead', label: '', type: 'text', options: '' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const load = () => api('/custom-fields').then(setFields).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };

  const add = (e) => {
    e.preventDefault();
    run(async () => {
      await api('/custom-fields', { method: 'POST', body: { ...form, options: splitOptions(form.options) } });
      setForm({ ...form, label: '', options: '' });
    });
  };

  return (
    <div className="page">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <h2>{t('set.fields')}</h2>
        <p className="muted">{t('set.fieldsHelp')}</p>
        {fields.length === 0 ? <p className="muted">{t('set.noFields')}</p> : (
          <table>
            <thead><tr><th>{t('set.label')}</th><th>{t('set.appliesTo')}</th><th>{t('set.type')}</th><th>{t('set.options')}</th><th /></tr></thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.id}>
                  <td>
                    <input defaultValue={f.label} aria-label={t('set.label')}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== f.label) run(() => api(`/custom-fields/${f.id}`, { method: 'PATCH', body: { label: v, options: f.options } })); }} />
                  </td>
                  <td>{t(`set.entity.${f.entity}`)}</td>
                  <td>{t(`ftype.${f.type}`)}</td>
                  <td>
                    {f.type === 'select' && (
                      <input defaultValue={f.options.join(', ')} aria-label={t('set.options')}
                        onBlur={(e) => { const o = splitOptions(e.target.value); if (o.join('|') !== f.options.join('|')) run(() => api(`/custom-fields/${f.id}`, { method: 'PATCH', body: { label: f.label, options: o } })); }} />
                    )}
                  </td>
                  <td><button className="danger" onClick={() => window.confirm(t('set.deleteField')) && run(() => api(`/custom-fields/${f.id}`, { method: 'DELETE' }))}>{t('common.delete')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form className="row add" onSubmit={add}>
          <label>{t('set.label')}<input value={form.label} onChange={set('label')} required /></label>
          <label>{t('set.appliesTo')}
            <select value={form.entity} onChange={set('entity')}><option value="lead">{t('set.entity.lead')}</option><option value="contact">{t('set.entity.contact')}</option></select>
          </label>
          <label>{t('set.type')}
            <select value={form.type} onChange={set('type')}>{TYPES.map((k) => <option key={k} value={k}>{t(`ftype.${k}`)}</option>)}</select>
          </label>
          {form.type === 'select' && <label>{t('set.options')}<input value={form.options} onChange={set('options')} required /></label>}
          <button className="primary">{t('set.addField')}</button>
        </form>
      </section>
    </div>
  );
}
