import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';

const TYPES = ['text', 'number', 'date', 'select', 'checkbox'];
const splitOptions = (v) => v.split(/[,،]/).map((o) => o.trim()).filter(Boolean);

function WhatsAppCard({ can }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState({ phone_number_id: '', waba_id: '', access_token: '' });
  const [templates, setTemplates] = useState([]);
  const [tpl, setTpl] = useState({ name: '', language: 'ar', category: 'UTILITY', body: '' });
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setT = (k) => (e) => setTpl({ ...tpl, [k]: e.target.value });

  const load = async () => {
    try {
      const s = await api('/whatsapp/connection');
      setSt(s); setF({ phone_number_id: s.phone_number_id || '', waba_id: s.waba_id || '', access_token: '' });
      if (s.connected) setTemplates(await api('/whatsapp/templates').catch(() => []));
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  useEffect(() => { load(); }, []);
  const run = async (fn, okText) => { try { setMsg(null); await fn(); if (okText) setMsg({ ok: true, text: okText }); await load(); } catch (err) { setMsg({ ok: false, text: err.message }); } };

  if (!st) return null;
  const manage = can('integrations.manage');
  return (
    <section className="card">
      <h2>{t('was.title')}</h2>
      <p className="muted">{t('was.help')}</p>
      {!st.allowed ? <p className="error">{t('was.notInPlan')}</p> : (
        <>
          {st.connected && <p className="ok-note">{t('was.connectedAs')} <b dir="ltr">{st.display_phone}</b>{st.verified_name ? ` (${st.verified_name})` : ''}</p>}
          {manage && (
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api('/whatsapp/connection', { method: 'PUT', body: f }); if (!r.subscribed) throw new Error(`${t('was.notSubscribed')} ${r.subscribe_error || ''}`); }); }}>
              <div className="row">
                <label>{t('was.phoneId')}<input dir="ltr" value={f.phone_number_id} onChange={set('phone_number_id')} required /></label>
                <label>{t('was.wabaId')}<input dir="ltr" value={f.waba_id} onChange={set('waba_id')} required /></label>
              </div>
              <label>{t('was.token')}<input dir="ltr" type="password" autoComplete="off" value={f.access_token} onChange={set('access_token')} required /></label>
              <p className="muted">{t('was.tokenNote')}</p>
              <div className="actions">
                <button className="primary">{st.connected ? t('was.update') : t('was.connect')}</button>
                {st.connected && <button type="button" className="danger" onClick={() => window.confirm(t('was.disconnectConfirm')) && run(() => api('/whatsapp/connection', { method: 'DELETE' }))}>{t('was.disconnect')}</button>}
              </div>
            </form>
          )}
          {st.connected && (
            <>
              <div className="form-section spaced-top">{t('was.templates')}</div>
              {templates.length > 0 && (
                <table>
                  <thead><tr><th>{t('wa.template')}</th><th>{t('was.tplLang')}</th><th>{t('was.tplCategory')}</th><th>{t('team.status')}</th></tr></thead>
                  <tbody>{templates.map((x) => <tr key={x.name + x.language}><td><strong dir="ltr">{x.name}</strong><div className="muted">{x.body}</div></td><td>{x.language}</td><td>{x.category}</td><td><span className={`badge ${x.status === 'APPROVED' ? 'active' : x.status === 'REJECTED' ? 'suspended' : 'pending'}`}>{x.status}</span></td></tr>)}</tbody>
                </table>
              )}
              {manage && (
                <form className="spaced-top" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/whatsapp/templates', { method: 'POST', body: tpl }); setTpl({ ...tpl, name: '', body: '' }); }, t('was.tplSent')); }}>
                  <div className="row">
                    <label>{t('was.tplName')}<input dir="ltr" value={tpl.name} onChange={setT('name')} pattern="[a-z0-9_]+" required /></label>
                    <label className="narrow-field">{t('was.tplLang')}<input dir="ltr" value={tpl.language} onChange={setT('language')} required /></label>
                    <label>{t('was.tplCategory')}<select value={tpl.category} onChange={setT('category')}><option>UTILITY</option><option>MARKETING</option></select></label>
                  </div>
                  <label>{t('was.tplBody')}<textarea rows="3" value={tpl.body} onChange={setT('body')} required /></label>
                  <div className="actions"><button>{t('was.tplCreate')}</button></div>
                </form>
              )}
            </>
          )}
        </>
      )}
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

export default function SettingsPage({ can }) {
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
      <WhatsAppCard can={can} />
      {can('settings.manage') && (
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
      )}
    </div>
  );
}
