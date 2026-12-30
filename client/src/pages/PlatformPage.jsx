import { useEffect, useState } from 'react';
import { api, blobUrl } from '../lib/api.js';
import { Lines } from './SubscriptionPanel.jsx';
import { t, dateOnly, dateTime, relTime, getLang } from '../lib/i18n.js';
import { COUNTRIES } from '../lib/countries.js';
import CompanyDetail from './CompanyDetail.jsx';

const EMPTY_PLAN = { wa_numbers: 1, name: '', name_en: '', tagline: '', tagline_en: '', max_users: '', max_leads: '', whatsapp: false, meta: false, ai: false, is_default: false,
  price_model: 'flat', prices: [], is_public: false, is_featured: false, sort_order: 0, trial_days: 14 };
// Prices are edited as rows (country, currency, monthly, yearly) and stored keyed by country.
const toForm = (p) => ({ id: p.id, name: p.name, name_en: p.name_en || '', tagline: p.tagline || '', tagline_en: p.tagline_en || '', max_users: p.max_users ?? '', max_leads: p.max_leads ?? '',
  whatsapp: Boolean(p.features?.whatsapp), meta: Boolean(p.features?.meta), ai: Boolean(p.features?.ai), is_default: p.is_default,
  price_model: p.price_model || 'flat', is_public: Boolean(p.is_public), is_featured: Boolean(p.is_featured), sort_order: p.sort_order ?? 0, trial_days: p.trial_days ?? 14,
  prices: Object.entries(p.prices || {}).map(([country, v]) => ({ country, currency: v.currency, monthly: v.monthly ?? '', yearly: v.yearly ?? '', extra_user_monthly: v.extra_user_monthly ?? '', extra_user_yearly: v.extra_user_yearly ?? '',
    extra_number_monthly: v.extra_number_monthly ?? '', extra_number_yearly: v.extra_number_yearly ?? '' })), wa_numbers: p.wa_numbers ?? 1 });
const num = (v) => (v === '' || v == null ? null : Number(v));
const toBody = (f) => ({ name: f.name, name_en: f.name_en || null, tagline: f.tagline || null, tagline_en: f.tagline_en || null, max_users: num(f.max_users), max_leads: num(f.max_leads),
  features: { whatsapp: f.whatsapp, meta: f.meta, ai: f.ai }, is_default: f.is_default, price_model: f.price_model, is_public: f.is_public, is_featured: f.is_featured,
  sort_order: Number(f.sort_order) || 0, trial_days: Number(f.trial_days) || 0,
  prices: Object.fromEntries(f.prices.filter((r) => r.country && r.currency).map((r) => [r.country, { currency: r.currency.toUpperCase(), monthly: num(r.monthly), yearly: num(r.yearly), extra_user_monthly: num(r.extra_user_monthly), extra_user_yearly: num(r.extra_user_yearly),
    extra_number_monthly: num(r.extra_number_monthly), extra_number_yearly: num(r.extra_number_yearly) }])), wa_numbers: Math.max(1, Number(f.wa_numbers) || 1) });

function PlanRow({ plan, onSave, onDelete, isNew }) {
  const [f, setF] = useState(plan);
  useEffect(() => setF(plan), [plan.id]);
  const ar = getLang() === 'ar';
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setPrice = (i, k, v) => setF({ ...f, prices: f.prices.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'country' && !r.currency ? { currency: COUNTRIES.find((c) => c.code === v)?.currency || '' } : {}) } : r)) });
  const used = f.prices.map((r) => r.country);
  return (
    <form className="plan in-modal" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <div className="row">
        <label>{t('plat.planName')}<input value={f.name} onChange={set('name')} required minLength={2} /></label>
        <label>{t('plat.planNameEn')}<input dir="ltr" value={f.name_en} onChange={set('name_en')} /></label>
      </div>
      <div className="row">
        <label>{t('plat.tagline')}<input value={f.tagline} onChange={set('tagline')} maxLength={200} /></label>
        <label>{t('plat.taglineEn')}<input dir="ltr" value={f.tagline_en} onChange={set('tagline_en')} maxLength={200} /></label>
      </div>
      <div className="row">
        <label>{t('plat.maxUsers')}<input type="number" min="1" dir="ltr" value={f.max_users} onChange={set('max_users')} placeholder={t('plat.emptyUnlimited')} /></label>
        <label>{t('plat.maxLeads')}<input type="number" min="1" dir="ltr" value={f.max_leads} onChange={set('max_leads')} placeholder={t('plat.emptyUnlimited')} /></label>
        <label>{t('plat.trialDays')}<input type="number" min="0" max="365" dir="ltr" value={f.trial_days} onChange={set('trial_days')} /></label>
        <label>{t('plan.waNumbers')}<input type="number" min="1" max="100" dir="ltr" value={f.wa_numbers} onChange={set('wa_numbers')} /></label>
      </div>
      <div className="plan-checks">
        <label className="check"><input type="checkbox" checked={f.whatsapp} onChange={set('whatsapp')} />{t('plat.whatsapp')}</label>
        <label className="check"><input type="checkbox" checked={f.meta} onChange={set('meta')} />{t('plat.meta')}</label>
        <label className="check"><input type="checkbox" checked={f.ai} onChange={set('ai')} />{t('plat.ai')}</label>
      </div>
      <h3>{t('plat.pricing')}</h3>
      <label>{t('plat.priceModel')}
        <select value={f.price_model} onChange={set('price_model')}><option value="flat">{t('plat.flat')}</option><option value="per_user">{t('plat.perUser')}</option></select>
      </label>
      {f.prices.length > 0 && (
        <div className="table-wrap">
          <table className="prices">
            <thead><tr><th>{t('land.country')}</th><th>{t('q.currency')}</th><th>{t('land.monthly')}</th><th>{t('land.yearly')}</th><th>{t('plat.extraMonthly')}</th><th>{t('plat.extraYearly')}</th><th>{t('plan.extraNumberM')}</th><th>{t('plan.extraNumberY')}</th><th /></tr></thead>
            <tbody>
              {f.prices.map((r, i) => (
                <tr key={i}>
                  <td><select value={r.country} onChange={(e) => setPrice(i, 'country', e.target.value)} required aria-label={t('land.country')}>
                    <option value="">—</option>
                    <option value="default" disabled={used.includes('default') && r.country !== 'default'}>{t('plat.allOther')}</option>
                    {COUNTRIES.filter((c) => c.code !== 'OTHER').map((c) => <option key={c.code} value={c.code} disabled={used.includes(c.code) && r.country !== c.code}>{ar ? c.ar : c.en}</option>)}
                  </select></td>
                  <td><input dir="ltr" value={r.currency} onChange={(e) => setPrice(i, 'currency', e.target.value)} maxLength={3} required aria-label={t('q.currency')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.monthly} onChange={(e) => setPrice(i, 'monthly', e.target.value)} aria-label={t('land.monthly')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.yearly} onChange={(e) => setPrice(i, 'yearly', e.target.value)} aria-label={t('land.yearly')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.extra_user_monthly} onChange={(e) => setPrice(i, 'extra_user_monthly', e.target.value)} aria-label={t('plat.extraMonthly')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.extra_user_yearly} onChange={(e) => setPrice(i, 'extra_user_yearly', e.target.value)} aria-label={t('plat.extraYearly')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.extra_number_monthly} onChange={(e) => setPrice(i, 'extra_number_monthly', e.target.value)} aria-label={t('plan.extraNumberM')} /></td>
                  <td><input dir="ltr" type="number" min="0" step="0.01" value={r.extra_number_yearly} onChange={(e) => setPrice(i, 'extra_number_yearly', e.target.value)} aria-label={t('plan.extraNumberY')} /></td>
                  <td><button type="button" className="danger" onClick={() => setF({ ...f, prices: f.prices.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button type="button" onClick={() => setF({ ...f, prices: [...f.prices, { country: used.includes('default') ? '' : 'default', currency: used.includes('default') ? '' : 'USD', monthly: '', yearly: '', extra_user_monthly: '', extra_user_yearly: '', extra_number_monthly: '', extra_number_yearly: '' }] })}>{t('plat.addPrice')}</button>
      <p className="muted">{t('plat.extraHelp')}</p>
      <h3>{t('plat.onSite')}</h3>
      <div className="plan-checks">
        <label className="check"><input type="checkbox" checked={f.is_public} onChange={set('is_public')} />{t('plat.public')}</label>
        <label className="check"><input type="checkbox" checked={f.is_featured} onChange={set('is_featured')} />{t('land.popular')}</label>
        <label className="check"><input type="checkbox" checked={f.is_default} onChange={set('is_default')} />{t('plat.default')}</label>
        <label className="narrow-field">{t('plat.order')}<input type="number" min="0" max="999" dir="ltr" value={f.sort_order} onChange={set('sort_order')} /></label>
      </div>
      <div className="plan-foot">
        {!isNew && <span className="muted">{plan.tenants} {t('plat.companiesOnPlan')}</span>}
        <span className="spacer" />
        {!isNew && plan.tenants === 0 && <button type="button" className="danger" onClick={onDelete}>{t('common.delete')}</button>}
        <button className="primary">{isNew ? t('plat.addPlan') : t('common.save')}</button>
      </div>
    </form>
  );
}

// Payments companies sent by transfer: check the receipt, then confirm (the change applies by itself) or reject.
function OrdersCard({ onDecided }) {
  const [view, setView] = useState('open');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const load = () => api(`/platform/orders${view === 'done' ? '?status=done' : ''}`).then(setRows).catch((e) => setError(e.message));
  useEffect(() => { setRows(null); load(); }, [view]);
  const decide = async (o, verdict) => {
    let note = null;
    if (verdict === 'reject') { note = window.prompt(t('pord.why')); if (note === null) return; }
    else if (!window.confirm(`${t('pord.confirmAsk')} ${o.amount} ${o.currency} · ${o.company}`)) return;
    try { setError(''); await api(`/platform/orders/${o.id}/${verdict}`, { method: 'POST', body: { note } }); await load(); onDecided?.(); } catch (e) { setError(e.message); }
  };
  const receipt = (o) => blobUrl(`/platform/orders/${o.id}/proof`).then((u) => window.open(u, '_blank', 'noopener')).catch((e) => setError(e.message));
  return (
    <section className="card">
      <div className="subs-head">
        <h2>{t('pord.title')}</h2>
        <div className="seg">
          <button type="button" className={view === 'open' ? 'active' : ''} onClick={() => setView('open')}>{t('pord.open')}</button>
          <button type="button" className={view === 'done' ? 'active' : ''} onClick={() => setView('done')}>{t('pord.done')}</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {rows && rows.length === 0 && <p className="muted">{t(view === 'open' ? 'pord.none' : 'pord.noneDone')}</p>}
      {(rows || []).map((o) => (
        <div key={o.id} className={`pord ${o.status}`}>
          <div className="pord-head">
            <div><strong>{o.company}</strong>{o.country && <span className="muted"> · {o.country}</span>}
              <div className="muted">{o.by_name} · <span dir="ltr">{o.by_email}</span></div></div>
            <div className="pord-sum"><b dir="ltr">{Number(o.amount).toLocaleString('en')} {o.currency}</b>
              <span className={`badge ${o.status === 'submitted' ? 'pending' : o.status === 'paid' ? 'active' : o.status === 'rejected' ? 'suspended' : ''}`}>{t(`pay.st.${o.status === 'awaiting_payment' ? 'awaiting' : o.status}`)}</span></div>
          </div>
          <p className="pord-what">{t(`pay.kind.${o.kind}`)} · <span dir="ltr">{o.ref}</span> · {dateOnly(o.submitted_at || o.created_at)}</p>
          <Lines lines={o.lines} amount={o.amount} currency={o.currency} />
          <p className="muted">
            {o.payment_method && <>{t('pay.paidBy')}: {o.payment_method} · </>}{t('pay.transferNo')}: <span dir="ltr">{o.payment_ref || '—'}</span>
            {o.has_proof && <> · <button type="button" className="link" onClick={() => receipt(o)}>{t('pay.viewReceipt')}</button></>}
            {o.note && <> · {o.note}</>}{o.decided_by && <> · <span dir="ltr">{o.decided_by}</span></>}
          </p>
          {view === 'open' && (
            <div className="actions">
              <button type="button" className="primary" onClick={() => decide(o, 'confirm')}>{t('pord.confirm')}</button>
              <button type="button" className="danger" onClick={() => decide(o, 'reject')}>{t('pord.reject')}</button>
              {o.status !== 'submitted' && <span className="muted">{t('pord.notSentYet')}</span>}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

// Where companies send the money. A country's own methods replace the general ones for companies of that country.
function PayMethodsCard() {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const ar = getLang() === 'ar';
  useEffect(() => { api('/platform/settings/payments').then((r) => setRows(r.methods)).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!rows) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  const set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = async (e) => {
    e.preventDefault();
    try { const r = await api('/platform/settings/payments', { method: 'PUT', body: { methods: rows.map((m) => ({ ...m, title_en: m.title_en || null, details_en: m.details_en || null })) } }); setRows(r.methods); setMsg({ ok: true, text: t('ai.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>{t('pm.title')}</h2>
      <p className="muted">{t('pm.help')}</p>
      {rows.map((m, i) => (
        <div key={i} className="pm-row">
          <div className="row">
            <label>{t('land.country')}
              <select value={m.country} onChange={(e) => set(i, 'country', e.target.value)}>
                <option value="default">{t('plat.allOther')}</option>
                {COUNTRIES.filter((c) => c.code !== 'OTHER').map((c) => <option key={c.code} value={c.code}>{ar ? c.ar : c.en}</option>)}
              </select>
            </label>
            <label>{t('pm.name')}<input value={m.title} onChange={(e) => set(i, 'title', e.target.value)} required maxLength={80} placeholder={t('pm.nameEx')} /></label>
            <label>{t('pm.nameEn')}<input dir="ltr" value={m.title_en || ''} onChange={(e) => set(i, 'title_en', e.target.value)} maxLength={80} /></label>
          </div>
          <div className="row">
            <label>{t('pm.details')}<textarea rows="3" value={m.details} onChange={(e) => set(i, 'details', e.target.value)} required maxLength={600} placeholder={t('pm.detailsEx')} /></label>
            <label>{t('pm.detailsEn')}<textarea rows="3" dir="ltr" value={m.details_en || ''} onChange={(e) => set(i, 'details_en', e.target.value)} maxLength={600} /></label>
          </div>
          <button type="button" className="danger" onClick={() => setRows(rows.filter((_, j) => j !== i))}>{t('common.delete')}</button>
        </div>
      ))}
      <div className="actions">
        <button type="button" onClick={() => setRows([...rows, { country: 'default', title: '', title_en: '', details: '', details_en: '' }])}>{t('pm.add')}</button>
        <button className="primary">{t('common.save')}</button>
      </div>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </form>
  );
}

// Other platform admins: invited by email, each chooses their own password.
// Two-step sign-in for the admin who is signed in: switch on with an authenticator app, keep the recovery codes, switch off.
function MfaCard({ onChange }) {
  const [st, setSt] = useState(null);
  const [setup, setSetup] = useState(null);   // { secret, qr } while switching on
  const [codes, setCodes] = useState(null);   // recovery codes, shown once
  const [code, setCode] = useState('');
  const [off, setOff] = useState(null);       // { password, code } while switching off
  const [msg, setMsg] = useState(null);
  const load = () => api('/platform/mfa').then((r) => { setSt(r); onChange?.(r.enabled); }).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => { try { setMsg(null); await fn(); } catch (err) { setMsg({ ok: false, text: err.message }); } };
  const start = () => run(async () => { setSetup(await api('/platform/mfa/setup', { method: 'POST' })); setCode(''); });
  const enable = (e) => { e.preventDefault(); run(async () => { const r = await api('/platform/mfa/enable', { method: 'POST', body: { code } }); setCodes(r.recovery_codes); setSetup(null); setCode(''); load(); }); };
  const renew = () => { const c = window.prompt(t('mfa.askCode')); if (c) run(async () => { setCodes((await api('/platform/mfa/recovery', { method: 'POST', body: { code: c } })).recovery_codes); load(); }); };
  const disable = (e) => { e.preventDefault(); run(async () => { await api('/platform/mfa/disable', { method: 'POST', body: off }); setOff(null); setCodes(null); load(); }); };
  if (!st) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  return (
    <section className="card mfa-card">
      <h2>{t('mfa.cardTitle')} {st.enabled ? <span className="badge active">{t('mfa.on')}</span> : <span className="badge pending">{t('mfa.off')}</span>}</h2>
      <p className="muted">{t('mfa.cardHelp')}</p>
      {codes && (
        <div className="mfa-codes">
          <strong>{t('mfa.codesTitle')}</strong>
          <p className="muted">{t('mfa.codesHelp')}</p>
          <ul dir="ltr">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          <button type="button" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>{t('mfa.copyCodes')}</button>
          <button type="button" className="link" onClick={() => setCodes(null)}>{t('mfa.savedThem')}</button>
        </div>
      )}
      {!st.enabled && !setup && <button className="primary" type="button" onClick={start}>{t('mfa.enable')}</button>}
      {!st.enabled && setup && (
        <form className="mfa-setup" onSubmit={enable}>
          <ol>
            <li>{t('mfa.step1')}</li>
            <li>{t('mfa.step2')}<br /><img src={setup.qr} alt={t('mfa.qrAlt')} width="190" height="190" /><br /><small className="muted">{t('mfa.orType')}</small> <code dir="ltr">{setup.secret}</code></li>
            <li>{t('mfa.step3')}<br /><input dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required minLength={6} maxLength={10} placeholder="123456" className="mfa-input" /></li>
          </ol>
          <button className="primary" type="submit">{t('mfa.confirm')}</button> <button type="button" onClick={() => setSetup(null)}>{t('common.cancel')}</button>
        </form>
      )}
      {st.enabled && !off && (
        <div className="mfa-actions">
          <span className="muted">{t('mfa.left')}: <b>{st.recovery_left}</b></span>
          <button type="button" onClick={renew}>{t('mfa.newCodes')}</button>
          <button type="button" className="danger" onClick={() => setOff({ password: '', code: '' })}>{t('mfa.disable')}</button>
        </div>
      )}
      {st.enabled && off && (
        <form className="row" onSubmit={disable}>
          <label>{t('auth.password')}<input type="password" dir="ltr" value={off.password} onChange={(e) => setOff({ ...off, password: e.target.value })} required /></label>
          <label>{t('mfa.code')}<input dir="ltr" inputMode="numeric" value={off.code} onChange={(e) => setOff({ ...off, code: e.target.value })} required minLength={6} /></label>
          <button className="danger" type="submit">{t('mfa.disable')}</button><button type="button" onClick={() => setOff(null)}>{t('common.cancel')}</button>
        </form>
      )}
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

function AdminsCard() {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ name: '', email: '' });
  const [msg, setMsg] = useState(null);
  const load = () => api('/platform/admins').then(setList).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  const invite = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/platform/admins', { method: 'POST', body: f });
      setF({ name: '', email: '' }); setMsg({ ok: true, text: r.sent ? t('adm.sent') : `${t('adm.copyLink')} ${r.link}` }); load();
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const resetMfa = async (a) => {
    if (!window.confirm(`${t('mfa.resetConfirm')} ${a.email}`)) return;
    try { await api(`/platform/admins/${a.id}/mfa-reset`, { method: 'POST' }); load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const remove = async (a) => {
    if (!window.confirm(`${t('adm.removeConfirm')} ${a.email}`)) return;
    try { await api(`/platform/admins/${a.id}`, { method: 'DELETE' }); load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('adm.title')}</h2>
      <p className="muted">{t('adm.help')}</p>
      <div className="table-wrap"><table>
        <thead><tr><th>{t('team.name')}</th><th>{t('auth.email')}</th><th>{t('team.status')}</th><th /></tr></thead>
        <tbody>{list.map((a) => (
          <tr key={a.id}><td><strong>{a.name}</strong>{a.me && <span className="muted"> ({t('adm.you')})</span>}</td><td dir="ltr">{a.email}</td>
            <td><span className={`badge ${a.invite_pending ? 'pending' : 'active'}`}>{a.invite_pending ? t('adm.invited') : t('status.active')}</span>
              {!a.invite_pending && <span className={`badge ${a.mfa ? 'active' : 'pending'} mfa-badge`}>{t('mfa.short')}: {a.mfa ? t('mfa.on') : t('mfa.off')}</span>}</td>
            <td>{!a.me && a.mfa && <button onClick={() => resetMfa(a)}>{t('mfa.reset')}</button>} {!a.me && <button className="danger" onClick={() => remove(a)}>{t('common.delete')}</button>}</td></tr>
        ))}</tbody>
      </table></div>
      <form className="row spaced-top" onSubmit={invite}>
        <label>{t('team.name')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></label>
        <label>{t('auth.email')}<input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
        <button className="primary">{t('adm.invite')}</button>
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'} dir="auto">{msg.text}</p>}
    </section>
  );
}

function SignupCard() {
  const [mode, setMode] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/platform/settings/signup').then((r) => setMode(r.mode)).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const save = async (m) => { try { setMode((await api('/platform/settings/signup', { method: 'PUT', body: { mode: m } })).mode); setMsg({ ok: true, text: t('ai.saved') }); } catch (err) { setMsg({ ok: false, text: err.message }); } };
  if (!mode) return null;
  return (
    <section className="card">
      <h2>{t('sgn.title')}</h2>
      <label className="check"><input type="radio" name="signup" checked={mode === 'trial'} onChange={() => save('trial')} />{t('sgn.trial')}</label>
      <label className="check"><input type="radio" name="signup" checked={mode === 'approval'} onChange={() => save('approval')} />{t('sgn.approval')}</label>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

// WhatsApp and Facebook stay "coming soon" for companies until Meta approves the app for outside businesses.
function ChannelsCard() {
  const [ch, setCh] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/platform/settings/channels').then(setCh).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const save = async (next) => { try { setCh(await api('/platform/settings/channels', { method: 'PUT', body: next })); setMsg({ ok: true, text: t('ai.saved') }); } catch (err) { setMsg({ ok: false, text: err.message }); } };
  if (!ch) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  return (
    <section className="card">
      <h2>{t('chn.title')}</h2>
      <p className="muted">{t('chn.help')}</p>
      <label className="check"><input type="checkbox" checked={ch.whatsapp} onChange={(e) => save({ ...ch, whatsapp: e.target.checked })} />{t('chn.whatsapp')}</label>
      <label className="check"><input type="checkbox" checked={ch.meta} onChange={(e) => save({ ...ch, meta: e.target.checked })} />{t('chn.meta')}</label>
      <label className="check"><input type="checkbox" checked={Boolean(ch.ig_comments)} onChange={(e) => save({ ...ch, ig_comments: e.target.checked })} />{t('chn.igComments')}</label>
      <label className="check"><input type="checkbox" checked={Boolean(ch.messages)} onChange={(e) => save({ ...ch, messages: e.target.checked })} />{t('chn.messages')}</label>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

// The WhatsApp number behind the floating support button that companies and visitors see.
// Off-server backups: taken every night by the server's backup container; this only shows how they went.
const fmtSize = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
// The server's disk: the database, the files and the local backups all sit on it.
function DiskCard({ d }) {
  if (!d) return null;
  const used = Math.min(100, Math.max(0, 100 - d.free_pct));
  const badge = d.level === 'ok' ? 'active' : d.level === 'low' ? 'pending' : 'suspended';
  return (
    <section className="card disk-card" id="disk-card">
      <h2>{t('dk.title')} <span className={`badge ${badge}`}>{t(`dk.${d.level}`)}</span></h2>
      <div className={`disk-bar ${d.level}`} role="img" aria-label={`${t('dk.free')} ${d.free_pct}%`}><span style={{ width: `${used}%` }} /></div>
      <p className="disk-line"><b>{t('dk.free')}:</b> <span dir="ltr">{fmtSize(d.free)}</span> {t('dk.of')} <span dir="ltr">{fmtSize(d.total)}</span> <span className="muted" dir="ltr">({d.free_pct}%)</span> · {t('dk.db')}: <span dir="ltr">{fmtSize(d.db_bytes)}</span></p>
      {d.level !== 'ok' && <p className="error">{t(`dk.banner.${d.level}`)} {t('dk.advice')}</p>}
      <p className="muted">{t('dk.help')}</p>
    </section>
  );
}

function BackupCard({ st }) {
  if (!st) return null;
  const badge = st.state === 'ok' ? 'active' : st.state === 'problem' ? 'suspended' : 'pending';
  return (
    <section className="card backup-card" id="backup-card">
      <h2>{t('bk.title')} <span className={`badge ${badge}`}>{t(`bk.${st.state}`)}</span></h2>
      <p className="muted">{t('bk.help')}</p>
      {st.state === 'off' ? (
        <p>{t('bk.offHelp')} <code dir="ltr">sudo bash /opt/sales-crm/deploy/backup-setup.sh</code></p>
      ) : (
        <>
          <p className="backup-last">
            <b>{t('bk.last')}:</b>{' '}
            {st.last_ok ? <>{dateTime(st.last_ok.finished_at)} <span className="muted">({relTime(st.last_ok.finished_at)})</span> · {t('bk.db')} <span dir="ltr">{fmtSize(st.last_ok.db_bytes)}</span>{st.last_ok.media_bytes > 0 && <> · {t('bk.files')} <span dir="ltr">{fmtSize(st.last_ok.media_bytes)}</span></>}</> : t('bk.never')}
          </p>
          {st.last_error && <p className="error">{t('bk.lastError')}: <span dir="ltr">{st.last_error}</span></p>}
          {st.state === 'problem' && !st.last_error && <p className="error">{t('bk.silent')}</p>}
          {st.runs.length > 0 && (
            <table className="backup-runs">
              <caption>{t('bk.recent')}</caption>
              <tbody>
                {st.runs.map((r) => (
                  <tr key={r.name}>
                    <td>{dateTime(r.finished_at)}</td>
                    <td><span className={`badge ${r.ok ? 'active' : 'suspended'}`}>{t(r.ok ? 'bk.done' : 'bk.failed')}</span></td>
                    <td dir="ltr">{r.ok ? fmtSize(r.db_bytes + r.media_bytes) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted">{t('bk.restoreHelp')} <code dir="ltr">sudo bash /opt/sales-crm/deploy/restore.sh</code></p>
        </>
      )}
    </section>
  );
}

function SupportCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/platform/settings/support').then(setF).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  const save = async (e) => { e.preventDefault(); try { setF(await api('/platform/settings/support', { method: 'PUT', body: { whatsapp: f.whatsapp, pixel: f.pixel || '' } })); setMsg({ ok: true, text: t('ai.saved') }); } catch (err) { setMsg({ ok: false, text: err.message }); } };
  if (!f) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  return (
    <section className="card">
      <h2>{t('sup.title')}</h2>
      <p className="muted">{t('sup.help')}</p>
      <form className="row" onSubmit={save}>
        <label>{t('sup.number')}<input dir="ltr" inputMode="tel" placeholder="201001234567" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} maxLength={20} /></label>
        <label>{t('sup.pixel')}<input dir="ltr" inputMode="numeric" placeholder="1234567890123456" value={f.pixel || ''} onChange={(e) => setF({ ...f, pixel: e.target.value.replace(/\D/g, '') })} maxLength={20} /><small className="muted">{t('sup.pixelHelp')}</small></label>
        <button className="primary" type="submit">{t('common.save')}</button>
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

// Keys for the "are you a person" check on signup. The secret is stored encrypted and never shown again.
function CaptchaCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => api('/platform/settings/captcha').then((v) => setF({ ...v, secret: '' })).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  if (!f) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  const save = async (e) => {
    e.preventDefault();
    try { await api('/platform/settings/captcha', { method: 'PUT', body: { site_key: f.site_key, ...(f.secret ? { secret: f.secret } : {}) } }); setMsg({ ok: true, text: t('ai.saved') }); load(); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('cap.title')} <span className={`badge ${f.on ? 'active' : 'pending'}`}>{t(f.on ? 'cap.on' : 'cap.off')}</span></h2>
      <p className="muted">{t('cap.help')}</p>
      <form onSubmit={save}>
        <label>Site key<input dir="ltr" value={f.site_key} onChange={(e) => setF({ ...f, site_key: e.target.value })} /></label>
        <label>Secret key<input dir="ltr" type="password" autoComplete="off" value={f.secret} placeholder={f.has_secret ? '••••••••' : ''} onChange={(e) => setF({ ...f, secret: e.target.value })} /></label>
        <div className="actions"><button className="primary">{t('common.save')}</button></div>
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

function AuditCard() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api('/platform/audit').then(setRows).catch(() => setRows([])); }, []);
  return (
    <section className="card">
      <h2>{t('aud.title')}</h2>
      {rows?.length === 0 && <p className="muted">{t('aud.empty')}</p>}
      <div className="table-wrap"><table>
        <tbody>{(rows || []).map((r) => (
          <tr key={r.id}><td className="muted">{relTime(r.created_at)}</td><td dir="ltr">{r.admin_email}</td><td>{t(`aud.${r.action}`)}</td><td dir="auto">{r.target}</td></tr>
        ))}</tbody>
      </table></div>
    </section>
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

// How full a company's plan is: "3 / 5", or just the count when the plan has no limit.
const Usage = ({ used, max }) => <span dir="ltr" className={max && used >= max ? 'over' : ''}>{used}{max ? ` / ${max}` : ''}</span>;
const dayOf = (v) => (v ? String(v).slice(0, 10) : '');

export default function PlatformPage() {
  const [openCompany, setOpenCompany] = useState(null); // the company whose page is open
  const [mfaOn, setMfaOn] = useState(true); // false once known: shows the reminder to switch two-step sign-in on
  useEffect(() => { api('/platform/mfa').then((r) => setMfaOn(r.enabled)).catch(() => {}); }, []);
  const [backup, setBackup] = useState(null); // off-server backup status; a banner shows when it stopped working
  useEffect(() => { api('/platform/backup').then(setBackup).catch(() => {}); }, []);
  const [disk, setDisk] = useState(null); // free space on the server; a banner shows when it runs low
  useEffect(() => { api('/platform/disk').then(setDisk).catch(() => {}); }, []);
  const [tab, setTab] = useState('companies');
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [planEditing, setPlanEditing] = useState(null); // the plan open in the editor ({} shape of EMPTY_PLAN for a new one)
  const [planError, setPlanError] = useState('');
  useEffect(() => { setPlanError(''); }, [planEditing]);

  // The company list is searched and paged on the server, so it stays quick however many companies there are.
  const [find, setFind] = useState({ q: '', state: '', page: 1 });
  const [total, setTotal] = useState(0);
  const SIZE = 25;
  const load = async () => {
    try {
      const qs = new URLSearchParams({ page: find.page, size: SIZE, ...(find.q ? { q: find.q } : {}), ...(find.state ? { state: find.state } : {}) });
      const [tn, pl, ov] = await Promise.all([api(`/platform/tenants?${qs}`), api('/platform/plans'), api('/platform/overview')]);
      setTenants(tn.items); setTotal(tn.total); setPlans(pl); setOverview(ov);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { const timer = setTimeout(load, find.q ? 300 : 0); return () => clearTimeout(timer); }, [find.q, find.state, find.page]);
  const pages = Math.max(1, Math.ceil(total / SIZE));
  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };
  const patchTenant = (id, body) => run(() => api(`/platform/tenants/${id}`, { method: 'PATCH', body }));
  const subscription = (c) => (c.status !== 'active' ? null : c.expired ? ['suspended', t('plat.expired')] : c.paid_until ? ['active', t('plat.paid')]
    : c.trial_ends_at ? ['pending', t('plat.trial')] : ['active', t('plat.unlimited')]);

  return (
    <div className="page wide">
      {!mfaOn && tab !== 'admins' && (
        <div className="mfa-nudge"><span>{t('mfa.nudge')}</span><button type="button" className="primary" onClick={() => setTab('admins')}>{t('mfa.enable')}</button></div>
      )}
      {backup?.state === 'problem' && tab !== 'setup' && (
        <div className="mfa-nudge backup-nudge" role="alert"><span>{t('bk.banner')}</span><button type="button" className="primary" onClick={() => setTab('setup')}>{t('bk.see')}</button></div>
      )}
      {disk && disk.level !== 'ok' && tab !== 'setup' && (
        <div className={`mfa-nudge ${disk.level === 'critical' ? 'backup-nudge' : ''}`} role="alert"><span>{t(`dk.banner.${disk.level}`)}</span><button type="button" className="primary" onClick={() => setTab('setup')}>{t('bk.see')}</button></div>
      )}
      <nav className="subnav" aria-label={t('plat.title')}>
        {['companies', 'payments', 'plans', 'admins', 'setup', 'log'].map((k) => <button key={k} type="button" className={tab === k ? 'active' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{t(`plat.tab.${k}`)}{k === 'payments' && overview?.payments_waiting > 0 && <span className="nav-count">{overview.payments_waiting}</span>}</button>)}
      </nav>
      {error && <div className="error">{error}</div>}

      {tab === 'companies' && (
        <>
          {overview && (
            <ul className="stat-row">
              {['total', 'active', 'on_trial', 'expired', 'pending', 'new_30d'].map((k) => <li key={k}><b>{overview[k]}</b><span>{t(`plat.ov.${k}`)}</span></li>)}
            </ul>
          )}
          <section className="card">
            <div className="subs-head">
              <h2>{t('plat.companies')}</h2>
              <div className="toolbar tight">
                <input className="search" placeholder={t('plat.findCompany')} value={find.q} onChange={(e) => setFind({ ...find, q: e.target.value, page: 1 })} />
                <select className="filter" value={find.state} onChange={(e) => setFind({ ...find, state: e.target.value, page: 1 })} aria-label={t('team.status')}>
                  <option value="">{t('plat.allStates')}</option>
                  {['pending', 'trial', 'paid', 'expired', 'suspended'].map((k) => <option key={k} value={k}>{t(`plat.state.${k}`)}</option>)}
                </select>
              </div>
            </div>
            <div className="table-wrap">
              <table className="companies">
                <thead><tr>
                  <th>{t('plat.company')}</th><th>{t('team.status')}</th><th>{t('team.plan')}</th>
                  <th>{t('plat.users')}</th><th>{t('plat.leadsCol')}</th><th>{t('plat.activity')}</th>
                  <th>{t('plat.trialEnds')}</th><th>{t('plat.paidUntil')}</th><th />
                </tr></thead>
                <tbody>
                  {tenants.map((c) => {
                    const sub = subscription(c);
                    return (
                      <tr key={c.id}>
                        <td><button type="button" className="link-btn company-open" onClick={() => setOpenCompany(c.id)} title={t('cd.open')}>{c.name}</button>
                          <select className="cycle-pick" value={c.country || ''} onChange={(e) => patchTenant(c.id, { country: e.target.value || null })} aria-label={t('land.country')}>
                            <option value="">{t('plat.noCountry')}</option>
                            {COUNTRIES.filter((x) => x.code !== 'OTHER').map((x) => <option key={x.code} value={x.code}>{getLang() === 'ar' ? x.ar : x.en}</option>)}
                          </select>
                          <div className="muted">{c.owner_name} · <span dir="ltr">{c.owner_email}</span></div>
                          <div className="muted">{t('plat.created')} {dateOnly(c.created_at)}</div></td>
                        <td><span className={`badge ${c.status}`}>{t(`status.${c.status}`)}</span>{sub && <div><span className={`badge ${sub[0]}`}>{sub[1]}</span></div>}</td>
                        <td>
                          <select value={c.plan_id || ''} onChange={(e) => patchTenant(c.id, { plan_id: e.target.value || null })} aria-label={t('team.plan')}>
                            <option value="">{t('plat.noPlan')}</option>
                            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          {c.requested_plan_id && <div className="plan-ask">{t('plat.asks')} <strong>{plans.find((p) => p.id === c.requested_plan_id)?.name || '—'}</strong> ({t(c.requested_cycle === 'yearly' ? 'land.yearly' : 'land.monthly')})</div>}
                        </td>
                        <td><Usage used={c.users} max={c.max_users} />
                          {c.max_users != null && <label className="extra-seats">{t('plat.extraSeats')}<input type="number" min="0" dir="ltr" defaultValue={c.extra_users} key={c.extra_users}
                            onBlur={(e) => { const v = Math.max(0, Math.round(Number(e.target.value)) || 0); if (v !== c.extra_users) patchTenant(c.id, { extra_users: v }); }} /></label>}
                          <label className="extra-seats" title={`${c.wa_used} / ${c.wa_numbers} ${t('plat.numbers')}`}>{t('plat.extraNumbers')}<input type="number" min="0" max="100" dir="ltr" defaultValue={c.extra_numbers} key={`n${c.extra_numbers}`}
                            onBlur={(e) => { const v = Math.min(100, Math.max(0, Math.round(Number(e.target.value)) || 0)); if (v !== c.extra_numbers) patchTenant(c.id, { extra_numbers: v }); }} /></label></td>
                        <td><Usage used={c.leads} max={c.max_leads} />
                          <label className="extra-seats" title={`${t('plat.libUsed')} ${(Number(c.library_used) / 1048576).toFixed(1)} MB`}>{t('plat.library')}<input type="number" min="0" step="1" dir="ltr" defaultValue={c.library_mb} key={c.library_mb}
                            onBlur={(e) => { const v = Math.min(102400, Math.max(0, Math.round(Number(e.target.value)) || 0)); if (v !== c.library_mb) patchTenant(c.id, { library_mb: v }); }} /><span dir="ltr">MB</span></label>
                          <small className="muted" dir="ltr">{(Number(c.library_used) / 1048576).toFixed(1)} MB</small>
                          <label className="check wa-manual"><input type="checkbox" checked={!!c.wa_manual} onChange={(e) => patchTenant(c.id, { wa_manual: e.target.checked })} />{t('plat.waManual')}</label></td>
                        <td className="muted">{c.last_seen_at ? relTime(c.last_seen_at) : '—'}<div>{c.messages_30d} {t('plat.msgs')} · {c.intake_30d} {t('plat.intake')}</div></td>
                        <td><input type="date" dir="ltr" value={dayOf(c.trial_ends_at)} onChange={(e) => patchTenant(c.id, { trial_ends_at: e.target.value || null })} aria-label={t('plat.trialEnds')} /></td>
                        <td><input type="date" dir="ltr" value={dayOf(c.paid_until)} onChange={(e) => patchTenant(c.id, { paid_until: e.target.value || null })} aria-label={t('plat.paidUntil')} />
                          {c.paid_until && <select className="cycle-pick" value={c.billing_cycle || 'monthly'} onChange={(e) => patchTenant(c.id, { billing_cycle: e.target.value })} aria-label={t('land.billing')}>
                            <option value="monthly">{t('land.monthly')}</option><option value="yearly">{t('land.yearly')}</option></select>}</td>
                        <td>
                          {c.status === 'pending' && <button className="primary" onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.approve')}</button>}
                          {c.status === 'active' && <button className="danger" onClick={() => patchTenant(c.id, { status: 'suspended' })}>{t('plat.suspend')}</button>}
                          {c.status === 'suspended' && <button onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.reactivate')}</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {tenants.length === 0 && <p className="muted pad">{t('plat.noCompanies')}</p>}
            <div className="pager">
              <span className="muted">{total === 0 ? 0 : (find.page - 1) * SIZE + 1}–{Math.min(find.page * SIZE, total)} {t('pay.l.of')} {total}</span>
              <button type="button" disabled={find.page <= 1} onClick={() => setFind({ ...find, page: find.page - 1 })}>{t('plat.prev')}</button>
              <span>{find.page} / {pages}</span>
              <button type="button" disabled={find.page >= pages} onClick={() => setFind({ ...find, page: find.page + 1 })}>{t('plat.next')}</button>
            </div>
            <p className="muted">{t('plat.datesHelp')}</p>
          </section>
        </>
      )}

      {tab === 'payments' && <><OrdersCard onDecided={load} /><PayMethodsCard /></>}

      {tab === 'plans' && (
        <section className="card">
          <div className="subs-head">
            <h2>{t('plat.plans')}</h2>
            <button type="button" className="primary" onClick={() => setPlanEditing(EMPTY_PLAN)}>{t('plat.newPlan')}</button>
          </div>
          <p className="muted">{t('plat.plansHelp')}</p>
          <div className="table-wrap">
            <table className="hover">
              <thead><tr>
                <th>{t('plat.planName')}</th><th>{t('plat.maxUsers')}</th><th>{t('plat.maxLeads')}</th><th>{t('plat.pricing')}</th>
                <th>{t('plat.extraSeats')}</th><th>{t('plat.features')}</th><th>{t('plat.onSite')}</th><th>{t('plat.companies')}</th>
              </tr></thead>
              <tbody>
                {plans.map((p) => {
                  const prices = Object.entries(p.prices || {});
                  const countryName = (k) => (k === 'default' ? t('plat.allOther') : (COUNTRIES.find((c) => c.code === k)?.[getLang() === 'ar' ? 'ar' : 'en'] || k));
                  const n = (v) => (v == null ? '—' : Number(v).toLocaleString('en'));
                  return (
                    <tr key={p.id} onClick={() => setPlanEditing({ ...toForm(p), tenants: p.tenants })}>
                      <td><strong>{p.name}</strong>{p.name_en && <div className="muted" dir="ltr">{p.name_en}</div>}</td>
                      <td>{p.max_users ?? t('subs.unlimited')}</td>
                      <td>{p.max_leads ? Number(p.max_leads).toLocaleString('en') : t('subs.unlimited')}</td>
                      <td>{prices.length === 0 ? <span className="muted">{t('plat.noPrice')}</span> : prices.map(([k, v]) => <div key={k} className="price-line">{countryName(k)}: <span dir="ltr">{n(v.monthly)} / {n(v.yearly)} {v.currency}</span></div>)}</td>
                      <td>{prices.map(([k, v]) => <div key={k} className="price-line" dir="ltr">{v.extra_user_monthly == null && v.extra_user_yearly == null ? '—' : `${n(v.extra_user_monthly)} / ${n(v.extra_user_yearly)}`}</div>)}</td>
                      <td>{[p.features?.whatsapp && `${t('plat.whatsapp')}${p.wa_numbers > 1 ? ` ×${p.wa_numbers}` : ''}`, p.features?.meta && t('plat.meta'), p.features?.ai && t('plat.ai')].filter(Boolean).map((x) => <span key={x} className="chip">{x}</span>)}</td>
                      <td>{p.is_public ? <span className="badge active">{t('plat.shown')}</span> : <span className="badge">{t('plat.hidden')}</span>}
                        {p.is_featured && <span className="badge pending">{t('land.popular')}</span>}{p.is_default && <span className="badge">{t('plat.default')}</span>}</td>
                      <td>{p.tenants}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {plans.length === 0 && <p className="muted pad">{t('plat.noPlans')}</p>}
          <p className="muted">{t('plat.priceCols')}</p>
          {planEditing && (
            <div className="overlay">
              <div className="card modal wide" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="modal-x" onClick={() => setPlanEditing(null)} aria-label={t('common.close')}>✕</button>
                <h2>{planEditing.id ? planEditing.name : t('plat.newPlan')}</h2>
                <PlanRow plan={planEditing} isNew={!planEditing.id}
                  onSave={async (f) => {
                    try { setError(''); await api(f.id ? `/platform/plans/${f.id}` : '/platform/plans', { method: f.id ? 'PATCH' : 'POST', body: toBody(f) }); setPlanEditing(null); await load(); }
                    catch (err) { setPlanError(err.message); }
                  }}
                  onDelete={() => { if (window.confirm(`${t('common.delete')}: ${planEditing.name}?`)) run(() => api(`/platform/plans/${planEditing.id}`, { method: 'DELETE' })).then(() => setPlanEditing(null)); }} />
                {planError && <p className="error">{planError}</p>}
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'admins' && <><MfaCard onChange={setMfaOn} /><AdminsCard /></>}
      {tab === 'setup' && <><DiskCard d={disk} /><BackupCard st={backup} /><SupportCard /><SignupCard /><CaptchaCard /><ChannelsCard /><MetaCard /><SmtpCard /></>}
      {tab === 'log' && <AuditCard />}
      {openCompany && <CompanyDetail id={openCompany} onClose={() => setOpenCompany(null)} />}
    </div>
  );
}
