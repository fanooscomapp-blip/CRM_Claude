import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateOnly } from '../lib/i18n.js';

const EMPTY_PLAN = { name: '', max_users: '', max_leads: '', whatsapp: false, meta: false, ai: false, is_default: false };
const toForm = (p) => ({ id: p.id, name: p.name, max_users: p.max_users ?? '', max_leads: p.max_leads ?? '',
  whatsapp: Boolean(p.features?.whatsapp), meta: Boolean(p.features?.meta), ai: Boolean(p.features?.ai), is_default: p.is_default });
const toBody = (f) => ({ name: f.name, max_users: f.max_users === '' ? null : Number(f.max_users),
  max_leads: f.max_leads === '' ? null : Number(f.max_leads), features: { whatsapp: f.whatsapp, meta: f.meta, ai: f.ai }, is_default: f.is_default });

function PlanRow({ plan, onSave, isNew }) {
  const [f, setF] = useState(plan);
  useEffect(() => setF(plan), [plan]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form className="plan" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <label>{t('plat.planName')}<input value={f.name} onChange={set('name')} required minLength={2} /></label>
      <label>{t('plat.maxUsers')}<input type="number" min="1" dir="ltr" value={f.max_users} onChange={set('max_users')} placeholder={t('plat.emptyUnlimited')} /></label>
      <label>{t('plat.maxLeads')}<input type="number" min="1" dir="ltr" value={f.max_leads} onChange={set('max_leads')} placeholder={t('plat.emptyUnlimited')} /></label>
      <label className="check"><input type="checkbox" checked={f.whatsapp} onChange={set('whatsapp')} />{t('plat.whatsapp')}</label>
      <label className="check"><input type="checkbox" checked={f.meta} onChange={set('meta')} />{t('plat.meta')}</label>
      <label className="check"><input type="checkbox" checked={f.ai} onChange={set('ai')} />{t('plat.ai')}</label>
      <label className="check"><input type="checkbox" checked={f.is_default} onChange={set('is_default')} />{t('plat.default')}</label>
      <div className="plan-foot">
        {!isNew && <span className="muted">{plan.tenants} {t('plat.companiesOnPlan')}</span>}
        <button className={isNew ? '' : 'primary'}>{isNew ? t('plat.addPlan') : t('common.save')}</button>
      </div>
    </form>
  );
}

function SmtpCard() {
  const [f, setF] = useState({ host: '', port: 587, user: '', from: '', password: '' });
  const [hasPassword, setHasPassword] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [msg, setMsg] = useState(null); // { ok, text }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const load = () => api('/platform/settings/smtp').then((v) => { setF({ host: v.host, port: v.port, user: v.user, from: v.from, password: '' }); setHasPassword(v.has_password); }).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    const body = { host: f.host, port: Number(f.port), user: f.user, from: f.from };
    if (f.password) body.password = f.password;
    try { await api('/platform/settings/smtp', { method: 'PUT', body }); setMsg({ ok: true, text: t('smtp.saved') }); load(); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const test = async () => {
    try { await api('/platform/settings/smtp/test', { method: 'POST', body: { to: testTo } }); setMsg({ ok: true, text: t('smtp.testOk') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('smtp.title')}</h2>
      <p className="muted">{t('smtp.help')}</p>
      <form onSubmit={save}>
        <div className="row">
          <label>{t('smtp.host')}<input dir="ltr" value={f.host} onChange={set('host')} placeholder="smtp.example.com" required /></label>
          <label className="narrow-field">{t('smtp.port')}<input dir="ltr" type="number" value={f.port} onChange={set('port')} required /></label>
        </div>
        <div className="row">
          <label>{t('smtp.user')}<input dir="ltr" value={f.user} onChange={set('user')} autoComplete="off" /></label>
          <label>{t('smtp.password')}<input dir="ltr" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" placeholder={hasPassword ? t('smtp.keep') : ''} /></label>
        </div>
        <label>{t('smtp.from')}<input dir="ltr" value={f.from} onChange={set('from')} /></label>
        <div className="actions"><button className="primary">{t('common.save')}</button></div>
      </form>
      <div className="row spaced-top">
        <label>{t('smtp.testTo')}<input dir="ltr" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} /></label>
        <button type="button" onClick={test} disabled={!testTo}>{t('smtp.test')}</button>
      </div>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

function MetaCard() {
  const [f, setF] = useState({ app_id: '', config_id: '', pages_config_id: '', verify_token: '', app_secret: '', graph_version: 'v27.0' });
  const [hasSecret, setHasSecret] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const load = () => api('/platform/settings/meta').then((v) => { setF({ app_id: v.app_id, config_id: v.config_id, pages_config_id: v.pages_config_id || '', verify_token: v.verify_token, app_secret: '', graph_version: v.graph_version || 'v27.0' }); setHasSecret(v.has_secret); }).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault();
    const body = { app_id: f.app_id, config_id: f.config_id, pages_config_id: f.pages_config_id, verify_token: f.verify_token, graph_version: f.graph_version };
    if (f.app_secret) body.app_secret = f.app_secret;
    try { await api('/platform/settings/meta', { method: 'PUT', body }); setMsg({ ok: true, text: t('smtp.saved') }); load(); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('meta.title')}</h2>
      <p className="muted">{t('meta.help')}</p>
      <form onSubmit={save}>
        <div className="row">
          <label>{t('meta.appId')}<input dir="ltr" value={f.app_id} onChange={set('app_id')} /></label>
          <label>{t('meta.secret')}<input dir="ltr" type="password" autoComplete="new-password" value={f.app_secret} onChange={set('app_secret')} placeholder={hasSecret ? t('smtp.keep') : ''} /></label>
        </div>
        <div className="row">
          <label>{t('meta.verify')}<input dir="ltr" value={f.verify_token} onChange={set('verify_token')} /></label>
          <label>{t('meta.configId')}<input dir="ltr" value={f.config_id} onChange={set('config_id')} /></label>
          <label className="narrow-field">{t('meta.graphVersion')}<input dir="ltr" value={f.graph_version} onChange={set('graph_version')} pattern="v[0-9]+\.[0-9]" required /></label>
        </div>
        <label>{t('meta.pagesConfigId')}<input dir="ltr" value={f.pages_config_id} onChange={set('pages_config_id')} /></label>
        <label>{t('meta.webhook')}<input dir="ltr" readOnly value={`${window.location.origin}/api/webhooks/meta`} onFocus={(e) => e.target.select()} /></label>
        <div className="actions"><button className="primary">{t('common.save')}</button></div>
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

export default function PlatformPage() {
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');
  const [newKey, setNewKey] = useState(0);

  const load = async () => {
    try {
      const [tn, pl] = await Promise.all([api('/platform/tenants'), api('/platform/plans')]);
      setTenants(tn); setPlans(pl);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); }, []);
  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };
  const patchTenant = (id, body) => run(() => api(`/platform/tenants/${id}`, { method: 'PATCH', body }));

  return (
    <div className="page">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <h2>{t('plat.companies')}</h2>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>{t('plat.company')}</th><th>{t('plat.owner')}</th><th>{t('team.status')}</th>
              <th>{t('team.plan')}</th><th>{t('plat.usage')}</th><th>{t('plat.created')}</th><th />
            </tr></thead>
            <tbody>
              {tenants.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.owner_name}<div className="muted" dir="ltr">{c.owner_email}</div></td>
                  <td><span className={`badge ${c.status}`}>{t(`status.${c.status}`)}</span></td>
                  <td>
                    <select value={c.plan_id || ''} onChange={(e) => patchTenant(c.id, { plan_id: e.target.value || null })}>
                      <option value="">{t('plat.noPlan')}</option>
                      {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td dir="ltr">{c.users} / {c.leads}</td>
                  <td>{dateOnly(c.created_at)}</td>
                  <td>
                    {c.status === 'pending' && <button className="primary" onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.approve')}</button>}
                    {c.status === 'active' && <button className="danger" onClick={() => patchTenant(c.id, { status: 'suspended' })}>{t('plat.suspend')}</button>}
                    {c.status === 'suspended' && <button onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.reactivate')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>{t('plat.plans')}</h2>
        <div className="plans">
          {plans.map((p) => (
            <PlanRow key={p.id} plan={{ ...toForm(p), tenants: p.tenants }}
              onSave={(f) => run(() => api(`/platform/plans/${p.id}`, { method: 'PATCH', body: toBody(f) }))} />
          ))}
          <PlanRow key={`new-${newKey}`} plan={EMPTY_PLAN} isNew
            onSave={(f) => run(async () => { await api('/platform/plans', { method: 'POST', body: toBody(f) }); setNewKey(newKey + 1); })} />
        </div>
      </section>

      <MetaCard />

      <SmtpCard />
    </div>
  );
}
