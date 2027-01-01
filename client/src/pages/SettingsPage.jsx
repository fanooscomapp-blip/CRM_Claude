import { setHelpSettingsTab } from '../lib/helpMap.js';
import { useEffect, useRef, useState } from 'react';
import SubscriptionPanel from './SubscriptionPanel.jsx';
import { THEMES, applyTheme, logoOf } from '../lib/theme.js';
import ApiCard from './ApiCard.jsx';
import { api } from '../lib/api.js';
import { setWeekStart } from '../lib/period.js';
import { t, SOURCES, sourceLabel, getLang } from '../lib/i18n.js';
import { startSignup, startWhatsAppSignup, signupRedirectUri, takeSignupReturn } from '../lib/facebook.js';
import { signupReturnKind } from '../lib/facebook.js';
import Icon from '../lib/icons.jsx';
import QuoteSettings from './QuoteSettings.jsx';
import ContractSettings from './ContractSettings.jsx';
import AwaySettings from './AwaySettings.jsx';

const TYPES = ['text', 'number', 'date', 'select', 'checkbox'];
const splitOptions = (v) => v.split(/[,،]/).map((o) => o.trim()).filter(Boolean);

// Who decides that a WhatsApp chat is a deal - the system for every new number, or a person from the chat -
// and a one-off clearing of the cards that piled up while it was automatic.
const CLEAN_DAYS = [2, 3, 5, 7, 14, 30];
function WaLeadMode({ st, manage, onChanged }) {
  const [days, setDays] = useState(2);
  const [count, setCount] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const recount = () => api(`/whatsapp/cleanup?days=${days}`).then((r) => setCount(r.count)).catch(() => setCount(null));
  useEffect(() => { if (manage) recount(); }, [days, manage]);
  const setMode = async (mode) => {
    // The whole card is one big click target and the choice changes what happens to every new chat: ask first.
    if (mode === st.lead_mode || !window.confirm(t(mode === 'auto' ? 'wal.confirmAuto' : 'wal.confirmManual'))) return;
    setMsg(null);
    try { await api('/whatsapp/lead-mode', { method: 'PUT', body: { mode } }); await onChanged(); setMsg({ ok: true, text: t('common.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const clean = async () => {
    if (!window.confirm(t('wal.cleanConfirm').replace('{n}', count))) return;
    setBusy(true); setMsg(null);
    try { const r = await api('/whatsapp/cleanup', { method: 'POST', body: { days } }); setMsg({ ok: true, text: t('wal.cleaned').replace('{n}', r.deleted) }); await recount(); }
    catch (err) { setMsg({ ok: false, text: err.message }); } finally { setBusy(false); }
  };
  return (
    <div className="wa-leadmode">
      <div className="form-section spaced-top">{t('wal.title')}</div>
      {['manual', 'auto'].map((m) => (
        <label key={m} className={`choice ${st.lead_mode === m ? 'on' : ''}`}>
          <input type="radio" name="wa-lead-mode" checked={st.lead_mode === m} disabled={!manage} onChange={() => setMode(m)} />
          <span><strong>{t(`wal.${m}`)}</strong><small className="muted">{t(`wal.${m}Help`)}</small></span>
        </label>
      ))}
      {manage && (
        <div className="wa-clean">
          <strong>{t('wal.cleanTitle')}</strong>
          <p className="muted">{t('wal.cleanHelp')}</p>
          <div className="wa-clean-row">
            <label>{t('wal.olderThan')}
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>{CLEAN_DAYS.map((d) => <option key={d} value={d}>{t(`wal.d${d}`)}</option>)}</select>
            </label>
            <span className="wa-clean-count">{count === null ? '' : count === 0 ? t('wal.none') : t('wal.found').replace('{n}', count)}</span>
            <button type="button" className="danger" disabled={busy || !count} onClick={clean}>{t('wal.clean')}</button>
          </div>
        </div>
      )}
      {msg && <div className={msg.ok ? 'success' : 'error'}>{msg.text}</div>}
    </div>
  );
}

function WhatsAppCard({ can }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState({ phone_number_id: '', waba_id: '', access_token: '' });
  const [templates, setTemplates] = useState([]);
  const [tpl, setTpl] = useState({ name: '', language: 'ar', category: 'UTILITY', body: '' });
  const tplVars = new Set([...(tpl.body || '').matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size; // each variable needs a sample value for Meta's review
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setT = (k) => (e) => setTpl({ ...tpl, [k]: e.target.value });

  // A company can run several numbers. Templates belong to a number's WhatsApp account, so they are shown per number.
  const [tplNumber, setTplNumber] = useState('');
  const [people, setPeople] = useState([]);
  const load = async () => {
    try {
      const s = await api('/whatsapp/connection');
      const only = s.numbers?.length === 1 ? s.numbers[0] : null;
      setSt(s); setF({ phone_number_id: only?.phone_number_id || '', waba_id: only?.waba_id || '', access_token: '' });
      const pick = s.numbers?.some((x) => x.id === tplNumber) ? tplNumber : s.numbers?.[0]?.id || '';
      setTplNumber(pick);
      if (s.connected) setTemplates(await api(`/whatsapp/templates${pick ? `?number_id=${pick}` : ''}`).catch(() => []));
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  useEffect(() => { load(); }, []);
  const showTemplatesOf = async (id) => { setTplNumber(id); setTemplates(await api(`/whatsapp/templates?number_id=${id}`).catch(() => [])); };
  useEffect(() => { if (can('integrations.manage')) api('/users').then(setPeople).catch(() => {}); }, []);
  const run = async (fn, okText) => { try { setMsg(null); await fn(); if (okText) setMsg({ ok: true, text: okText }); await load(); } catch (err) { setMsg({ ok: false, text: err.message }); } };

  const [signup, setSignup] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (can('integrations.manage')) api('/whatsapp/signup-config').then(setSignup).catch(() => setSignup({ ready: false })); }, []);
  // While a coexistence sync is running, keep the status fresh.
  useEffect(() => {
    const syncing = (st?.numbers || []).some((x) => ['requested', 'contacts', 'history'].includes(x.sync_status));
    if (!st?.connected || !syncing) return undefined;
    const id = setInterval(() => api('/whatsapp/connection').then((s2) => setSt((cur) => ({ ...cur, ...s2 }))).catch(() => {}), 8000);
    return () => clearInterval(id);
  }, [st?.connected, (st?.numbers || []).map((x) => x.sync_status).join()]);

  // Finish the connection with what Meta returned: the one-time code and, when its window reported them, the chosen account and number.
  const finishSignup = async (back) => {
    setBusy(true);
    try {
      if (back.error) throw new Error(back.error);
      setMsg({ ok: true, text: t('es.connecting') });
      const { code, redirect_uri: redirectUri, waba_id: wabaId, phone_number_id: phoneId, business_id: businessId, coexistence } = back;
      const r = await api('/whatsapp/embedded-signup', { method: 'POST', body: { code, redirect_uri: redirectUri || signupRedirectUri(), ...(wabaId ? { waba_id: wabaId } : {}), ...(phoneId ? { phone_number_id: phoneId } : {}), ...(businessId ? { business_id: businessId } : {}), ...(coexistence ? { coexistence: true } : {}) } });
      setMsg(r.sync_error ? { ok: false, text: `${t('es.syncWarn')} ${r.sync_error}` } : null);
      await load();
    } catch (err) {
      const known = { cancelled: 'es.cancelled', state: 'es.state' }[err.message];
      setMsg({ ok: false, text: known ? t(known) : err.message });
    } finally { setBusy(false); }
  };
  const connectWithMeta = async () => {
    setMsg({ ok: true, text: t('es.waiting') }); setBusy(true);
    const back = await startWhatsAppSignup(signup); // null = the browser blocked the window and the page is leaving for Meta instead
    if (back) await finishSignup(back);
  };
  // Back from Meta through the full-page trip (used when the browser blocks the small window).
  useEffect(() => { const back = takeSignupReturn(); if (back) finishSignup(back); }, []);

  if (!st) return null;
  const manage = can('integrations.manage');
  const numbers = st.numbers || [];
  const several = numbers.length > 1 || st.number_limit > 1; // names and "who works it" only matter with more than one number
  const room = st.can_add || numbers.length === 0;
  return (
    <section className="card">
      <h2>{t('was.title')}</h2>
      <p className="muted">{t('was.help')}</p>
      {!st.allowed ? <p className="error">{t('was.notInPlan')}</p> : (
        <>
          {numbers.map((x) => (
            <div key={x.id} className="wa-number">
              <p className="ok-note">{t('was.connectedAs')} <b dir="ltr">{x.display_phone}</b>{x.label ? ` · ${x.label}` : ''}{x.verified_name ? ` (${x.verified_name})` : ''} · {x.mode === 'coexistence' ? t('es.modeCoex') : t('es.modeApi')}
                {x.sync_status && <><br />{t(`sync.${x.sync_status}`)}{x.sync_status === 'history' && x.sync_progress != null ? ` (${x.sync_progress}%)` : ''}</>}
              </p>
              {x.over_limit && <p className="error">{t('was.overLimit')}</p>}
              {manage && several && <NumberSettings number={x} people={people} onSaved={load} />}
              {manage && <AwaySettings number={x} onSaved={load} />}
              {manage && <div className="actions"><button type="button" className="danger" onClick={() => window.confirm(t('was.disconnectConfirm')) && run(() => api(`/whatsapp/numbers/${x.id}`, { method: 'DELETE' }))}>{numbers.length > 1 ? t('was.disconnectThis') : t('was.disconnect')}</button></div>}
            </div>
          ))}
          {manage && several && <p className="muted">{t('was.numbersUsed').replace('{n}', numbers.length).replace('{max}', st.number_limit)}</p>}
          {manage && !room && <p className="muted">{t('was.limitNote').replace('{max}', st.number_limit)}</p>}
          {manage && room && (
            <div className="es-box">
              <button type="button" className="primary" disabled={busy || !signup?.ready} onClick={connectWithMeta}>{numbers.length ? t('was.addNumber') : t('es.button')}</button>
              <p className="muted">{signup && !signup.ready ? t('es.notReady') : t('es.help')}</p>
            </div>
          )}
          {manage && st.manual && (room || numbers.length === 1) && (
            <details className="manual-connect"><summary>{t('es.manual')}</summary>
            <form onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await api('/whatsapp/connection', { method: 'PUT', body: f }); if (!r.subscribed) throw new Error(`${t('was.notSubscribed')} ${r.subscribe_error || ''}`); if (r.registered === false) throw new Error(`${t('was.notRegistered')} ${r.register_error || ''}`); }); }}>
              <div className="row">
                <label>{t('was.phoneId')}<input dir="ltr" value={f.phone_number_id} onChange={set('phone_number_id')} required /></label>
                <label>{t('was.wabaId')}<input dir="ltr" value={f.waba_id} onChange={set('waba_id')} required /></label>
              </div>
              <label>{t('was.token')}<input dir="ltr" type="password" autoComplete="off" value={f.access_token} onChange={set('access_token')} required /></label>
              <p className="muted">{t('was.tokenNote')}</p>
              <div className="actions">
                <button className="primary">{numbers.some((x) => x.phone_number_id === f.phone_number_id) ? t('was.update') : t('was.connect')}</button>
              </div>
            </form>
            </details>
          )}
          {st.connected && <WaLeadMode st={st} manage={manage} onChanged={load} />}
          {st.connected && (
            <>
              <div className="form-section spaced-top">{t('was.templates')}</div>
              {numbers.length > 1 && (
                <label className="wa-tpl-number">{t('was.templatesOf')}
                  <select value={tplNumber} onChange={(e) => showTemplatesOf(e.target.value)}>{numbers.map((x) => <option key={x.id} value={x.id}>{x.label || x.display_phone}</option>)}</select>
                </label>
              )}
              {templates.length > 0 && (
                <table>
                  <thead><tr><th>{t('wa.template')}</th><th>{t('was.tplLang')}</th><th>{t('was.tplCategory')}</th><th>{t('team.status')}</th></tr></thead>
                  <tbody>{templates.map((x) => <tr key={x.name + x.language}><td><strong dir="ltr">{x.name}</strong><div className="muted">{x.body}</div></td><td>{x.language}</td><td>{x.category}</td><td><span className={`badge ${x.status === 'APPROVED' ? 'active' : x.status === 'REJECTED' ? 'suspended' : 'pending'}`}>{x.status}</span></td></tr>)}</tbody>
                </table>
              )}
              {manage && (
                <form className="spaced-top" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/whatsapp/templates', { method: 'POST', body: { ...tpl, examples: (tpl.examples || []).slice(0, tplVars), ...(tplNumber ? { number_id: tplNumber } : {}) } }); setTpl({ ...tpl, name: '', body: '', examples: [] }); }, t('was.tplSent')); }}>
                  <div className="row">
                    <label>{t('was.tplName')}<input dir="ltr" value={tpl.name} onChange={setT('name')} pattern="[a-z0-9_]+" required /></label>
                    <label className="narrow-field">{t('was.tplLang')}<input dir="ltr" value={tpl.language} onChange={setT('language')} required /></label>
                    <label>{t('was.tplCategory')}<select value={tpl.category} onChange={setT('category')}><option>UTILITY</option><option>MARKETING</option></select></label>
                  </div>
                  <label>{t('was.tplBody')}<textarea rows="3" value={tpl.body} onChange={setT('body')} required /></label>
                  {tplVars > 0 && (
                    <>
                      <p className="muted cust-hint">{t('was.tplExamples')}</p>
                      <div className="row">
                        {Array.from({ length: tplVars }, (_, i) => (
                          <label key={i}><span dir="ltr">{`{{${i + 1}}}`}</span><input value={tpl.examples?.[i] || ''} maxLength={200} required
                            onChange={(e) => { const ex = [...(tpl.examples || [])]; ex[i] = e.target.value; setTpl({ ...tpl, examples: ex }); }} /></label>
                        ))}
                      </div>
                    </>
                  )}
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

// One number's own name, and who works it: everyone, or chosen employees (then only they see its chats).
function NumberSettings({ number, people, onSaved }) {
  const [label, setLabel] = useState(number.label || '');
  const [restricted, setRestricted] = useState(Boolean(number.restricted));
  const [ids, setIds] = useState(number.user_ids || []);
  const [msg, setMsg] = useState(null);
  const changed = label !== (number.label || '') || restricted !== Boolean(number.restricted) || [...ids].sort().join() !== [...(number.user_ids || [])].sort().join();
  const save = async (e) => {
    e.preventDefault(); setMsg(null);
    try { await api(`/whatsapp/numbers/${number.id}`, { method: 'PATCH', body: { label: label.trim() || null, restricted, user_ids: restricted ? ids : [] } }); setMsg({ ok: true, text: t('smtp.saved') }); await onSaved(); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <form className="wa-number-form" onSubmit={save}>
      <label>{t('was.numberName')}<input value={label} maxLength={60} placeholder={t('was.numberNamePh')} onChange={(e) => setLabel(e.target.value)} /></label>
      <fieldset className="wa-who">
        <legend>{t('was.who')}</legend>
        <label className="check"><input type="radio" name={`who-${number.id}`} checked={!restricted} onChange={() => setRestricted(false)} />{t('was.whoAll')}</label>
        <label className="check"><input type="radio" name={`who-${number.id}`} checked={restricted} onChange={() => setRestricted(true)} />{t('was.whoSome')}</label>
        {restricted && <><UserChecks users={people} value={ids} onChange={setIds} /><p className="muted cust-hint">{t('was.whoNote')}</p></>}
      </fieldset>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
      {changed && <div className="actions"><button className="primary">{t('common.save')}</button></div>}
    </form>
  );
}

function UserChecks({ users, value, onChange, disabled }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="check-grid">
      {users.filter((u) => u.is_active).map((u) => (
        <label key={u.id} className="check"><input type="checkbox" disabled={disabled} checked={value.includes(u.id)} onChange={() => toggle(u.id)} />{u.name}</label>
      ))}
    </div>
  );
}

// TikTok lead forms reach the CRM through an automation service (Zapier or Make) that posts each lead to the
// company's own API key. Nothing to approve on TikTok's side, so it works today.
function TikTokCard({ onApi }) {
  const [d, setD] = useState(null);
  useEffect(() => { api('/api-keys').then(setD).catch(() => setD({ keys: [] })); }, []);
  return (
    <section className="card">
      <h2>{t('tt.title')}</h2>
      <p className="muted">{t('tt.intro')}</p>
      <ol className="guide-steps">
        <li>{t('tt.s1')} {d && d.keys.length === 0 && <strong>{t('tt.noKey')}</strong>} <button type="button" className="link" onClick={onApi}>{t('tt.openApi')}</button></li>
        <li>{t('tt.s2')}</li>
        <li>{t('tt.s3')}</li>
        <li>{t('tt.s4')}
          <table className="guide-map"><tbody>
            <tr><th>URL</th><td><code>{d?.endpoint || '…/api/v1/leads'}</code></td></tr>
            <tr><th>Method</th><td><code>POST</code></td></tr>
            <tr><th>Header</th><td><code>Authorization: Bearer tlk_…</code></td></tr>
          </tbody></table>
        </li>
        <li>{t('tt.s5')}
          <table className="guide-map"><tbody>
            <tr><th><code>name</code></th><td>{t('tt.f.name')}</td></tr>
            <tr><th><code>phone</code></th><td>{t('tt.f.phone')}</td></tr>
            <tr><th><code>email</code></th><td>{t('tt.f.email')}</td></tr>
            <tr><th><code>source</code></th><td><code>TikTok</code> {t('tt.f.source')}</td></tr>
          </tbody></table>
        </li>
        <li>{t('tt.s6')}</li>
      </ol>
      <p className="muted">{t('tt.where')}</p>
      <p className="muted">{t('tt.later')}</p>
    </section>
  );
}

// The company's look inside the app: one of the built-in colour themes, and its logo in place of ours.
function BrandingCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const input = useRef(null);
  useEffect(() => { api('/settings/branding').then(setF).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!f) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;
  const pick = (id) => { setF({ ...f, theme: id }); applyTheme(id); }; // shown at once; kept only when saved
  const pickLogo = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { setF({ ...f, logo: await logoOf(file) }); setMsg(null); } catch { setMsg({ ok: false, text: t('qt.logoRule') }); }
    e.target.value = '';
  };
  const save = async (e) => {
    e.preventDefault();
    try { const r = await api('/settings/branding', { method: 'PUT', body: f }); window.dispatchEvent(new CustomEvent('branding', { detail: r })); setMsg({ ok: true, text: t('ai.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <form className="card" onSubmit={save}>
      <h2>{t('br.title')}</h2>
      <p className="muted">{t('br.help')}</p>
      <div className="form-section">{t('br.color')}</div>
      <div className="theme-grid" role="radiogroup" aria-label={t('br.color')}>
        {THEMES.map((x) => (
          <label key={x.id} className={f.theme === x.id ? 'theme-pick active' : 'theme-pick'}>
            <input type="radio" name="theme" checked={f.theme === x.id} onChange={() => pick(x.id)} />
            <span className="theme-chip"><i style={{ background: x.dark }} /><i style={{ background: x.swatch }} /></span>
            {t(`br.t.${x.id}`)}
          </label>
        ))}
      </div>
      <div className="form-section">{t('br.logo')}</div>
      <div className="logo-row">
        <div className="logo-prev">{f.logo ? <div className="side-logo own"><img src={f.logo} alt="" /></div> : <div className="none">{t('br.noLogo')}</div>}</div>
        <div>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickLogo} />
          <div className="actions">
            <button type="button" onClick={() => input.current.click()}>{f.logo ? t('br.changeLogo') : t('br.pickLogo')}</button>
            {f.logo && <button type="button" className="link" onClick={() => setF({ ...f, logo: null })}>{t('br.removeLogo')}</button>}
          </div>
          <p className="muted">{t('br.logoHelp')}</p>
        </div>
      </div>
      <div className="actions"><button className="primary">{t('common.save')}</button></div>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </form>
  );
}

// Integrations as a catalogue: one tile per app, opened one at a time, so the page stays short as more are added.
// `ready: false` tiles are announced but not built yet.
const CATALOG = [
  { id: 'whatsapp', icon: 'inbox', tone: 'green', ready: true },
  { id: 'ai', icon: 'spark', tone: 'violet', ready: true },
  { id: 'meta', icon: 'megaphone', tone: 'blue', ready: true },
  { id: 'tiktok', icon: 'video', tone: 'ink', ready: true },
  { id: 'email', icon: 'mail', tone: 'sky', ready: true },
  { id: 'api', icon: 'plug', tone: 'amber', ready: true },
];
function Integrations({ can }) {
  const [open, setOpen] = useState(signupReturnKind); // back from Meta's sign-in: finish inside the page that started it
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const manage = can('integrations.manage');
  const load = () => Promise.all([api('/whatsapp/connection'), api('/settings/ai'), api('/settings/email-intake'), api('/meta/config'), api('/meta/pages'), api('/api-keys').catch(() => null)])
    .then(([wa, ai, em, mc, mp, ak]) => setSt({ tiktok: { allowed: true, on: false }, api: { allowed: true, on: Boolean(ak?.keys.length) }, meta: { allowed: mc.allowed, soon: mc.available === false, on: mp.some((p) => p.leads_enabled || p.comments_enabled || p.ig_comments_enabled || p.messages_enabled || p.ig_messages_enabled) }, whatsapp: { allowed: wa.allowed, soon: wa.available === false, on: wa.connected }, ai: { allowed: ai.allowed, on: ai.enabled && ai.has_key }, email: { allowed: true, on: em.available && em.enabled } }))
    .catch((e) => setError(e.message));
  useEffect(() => { if (!open) load(); }, [open]);

  if (open) {
    return (
      <>
        <button type="button" className="link back-link" onClick={() => setOpen(null)}><Icon name="back" size={16} />{t('int.all')}</button>
        {open === 'whatsapp' && <WhatsAppCard can={can} />}
        {open === 'ai' && <AiCard />}
        {open === 'email' && <EmailCard />}
        {open === 'meta' && <MetaPagesCard />}
        {open === 'api' && <ApiCard />}
        {open === 'tiktok' && <TikTokCard onApi={() => setOpen('api')} />}
      </>
    );
  }
  return (
    <section className="card">
      <h2>{t('int.title')}</h2>
      <p className="muted">{t('int.help')}</p>
      {error && <div className="error">{error}</div>}
      <ul className="int-grid">
        {CATALOG.map((x) => {
          const s = st?.[x.id];
          const locked = x.ready && s && !s.allowed;
          const state = !x.ready || s?.soon ? 'soon' : locked ? 'locked' : s?.on ? 'on' : 'off'; // soon: not built yet, or not opened to companies yet
          return (
            <li key={x.id} className={`int-tile ${state}`}>
              <span className={`int-icon tone-${x.tone}`}><Icon name={x.icon} size={24} /></span>
              <div className="int-body">
                <strong>{t(`int.${x.id}`)}</strong>
                <p>{t(`int.${x.id}.d`)}</p>
              </div>
              <div className="int-foot">
                <span className={`badge int-${state}`}>{t(`int.state.${state}`)}</span>
                {state !== 'soon' && !locked && (manage || x.id === 'whatsapp') && (
                  <button type="button" className={s?.on ? '' : 'primary'} disabled={!st} onClick={() => setOpen(x.id)}>{s?.on ? t('int.manage') : t('int.connect')}</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Where a source's messages go: every company decides this for itself, per source.
const Destination = ({ value, onChange }) => (
  <label className="mp-sub">{t('mp.leadsTo')}
    <select value={value} onChange={(e) => onChange(e.target.value)}><option value="review">{t('mp.toReview')}</option><option value="pipeline">{t('mp.toPipeline')}</option></select>
  </label>
);

// Facebook Pages and Instagram as lead sources: connect once, then choose per Page what to receive.
function MetaPagesCard() {
  const [cfg, setCfg] = useState(null);
  const [pages, setPages] = useState([]);
  const [posts, setPosts] = useState(null); // { pageId, list } while choosing posts
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async () => { const [c, p] = await Promise.all([api('/meta/config'), api('/meta/pages')]); setCfg(c); setPages(p); };
  useEffect(() => {
    const back = takeSignupReturn('meta');
    (async () => {
      try {
        if (back?.error) throw new Error(back.error);
        if (back?.code) {
          setBusy(true); setMsg({ ok: true, text: t('mp.connecting') });
          const r = await api('/meta/connect', { method: 'POST', body: { code: back.code, redirect_uri: signupRedirectUri('meta') } });
          setMsg(r.taken.length ? { ok: false, text: `${t('mp.taken')} ${r.taken.join('، ')}` } : null);
        }
        await load();
      } catch (err) {
        const known = { cancelled: 'es.cancelled', state: 'es.state' }[err.message];
        setMsg({ ok: false, text: known ? t(known) : err.message }); load().catch(() => {});
      } finally { setBusy(false); }
    })();
  }, []);
  if (!cfg) return msg ? <div className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</div> : null; // a progress notice is not an error
  const open = cfg.sources || { ig_comments: false, messages: false }; // which extra sources the platform has opened
  const patch = (id, change) => setPages((cur) => cur.map((p) => (p.id === id ? { ...p, ...change, dirty: true } : p)));
  const save = async (p) => {
    try {
      const saved = await api(`/meta/pages/${p.id}`, { method: 'PATCH', body: { leads_enabled: p.leads_enabled, leads_mode: p.leads_mode, comments_enabled: p.comments_enabled, comments_mode: p.comments_mode, ig_comments_enabled: p.ig_comments_enabled, ig_comments_mode: p.ig_comments_mode, post_ids: p.post_ids,
        messages_enabled: p.messages_enabled, messages_mode: p.messages_mode, ig_messages_enabled: p.ig_messages_enabled, ig_messages_mode: p.ig_messages_mode } });
      setPages((cur) => cur.map((x) => (x.id === p.id ? saved : x)));
      setMsg(saved.notice === 'messages_unavailable' ? { ok: false, text: t('mp.msgRefused') } : { ok: true, text: t('mp.saved') });
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const remove = async (p) => {
    if (!window.confirm(t('mp.removeConfirm'))) return;
    try { await api(`/meta/pages/${p.id}`, { method: 'DELETE' }); await load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const choosePosts = async (p) => {
    try { setPosts({ pageId: p.id, list: await api(`/meta/pages/${p.id}/posts`) }); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('int.meta')}</h2>
      <p className="muted">{t('mp.help')}</p>
      {!cfg.allowed ? <p className="error">{t('mp.notInPlan')}</p> : !cfg.ready ? <p className="error">{t('mp.notReady')}</p> : (
        <button type="button" className={pages.length ? '' : 'primary'} disabled={busy} onClick={() => { setBusy(true); startSignup(cfg, 'meta'); }}>{pages.length ? t('mp.reconnect') : t('mp.connect')}</button>
      )}
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
      {pages.length === 0 && cfg.allowed && cfg.ready && <p className="muted">{t('mp.none')}</p>}
      <ul className="mp-list">
        {pages.map((p) => (
          <li key={p.id}>
            <div className="mp-head"><strong>{p.name}</strong>{p.ig_username && <span className="muted" dir="ltr">@{p.ig_username}</span>}</div>
            {p.last_error && <p className="error">{p.last_error}</p>}
            <label className="check"><input type="checkbox" checked={p.leads_enabled} onChange={(e) => patch(p.id, { leads_enabled: e.target.checked })} />{t('mp.leads')}</label>
            {p.leads_enabled && <Destination value={p.leads_mode} onChange={(v) => patch(p.id, { leads_mode: v })} />}
            {p.leads_enabled && <p className="muted mp-sub">{t('mp.leadsAccess')}</p>}
            <label className="check"><input type="checkbox" checked={p.comments_enabled} onChange={(e) => patch(p.id, { comments_enabled: e.target.checked })} />{t('mp.comments')}</label>
            {p.comments_enabled && (
              <div className="mp-sub row">
                <select value={p.post_ids ? 'some' : 'all'} onChange={(e) => (e.target.value === 'all' ? patch(p.id, { post_ids: null }) : choosePosts(p))} aria-label={t('mp.comments')}>
                  <option value="all">{t('mp.allPosts')}</option><option value="some">{t('mp.somePosts')}</option>
                </select>
                {p.post_ids && <button type="button" onClick={() => choosePosts(p)}>{p.post_ids.length} {t('mp.postsChosen')}</button>}
              </div>
            )}
            {p.comments_enabled && <Destination value={p.comments_mode} onChange={(v) => patch(p.id, { comments_mode: v })} />}
            {/* Sources Meta has not approved for the app yet are shown, but closed, so nobody ticks a box that cannot work. */}
            <label className={`check${open.messages ? '' : ' soon'}`}><input type="checkbox" disabled={!open.messages} checked={open.messages && p.messages_enabled} onChange={(e) => patch(p.id, { messages_enabled: e.target.checked })} />{t('mp.messages')}{!open.messages && <span className="soon-tag">{t('int.state.soon')}</span>}</label>
            {open.messages && p.messages_enabled && <Destination value={p.messages_mode} onChange={(v) => patch(p.id, { messages_mode: v })} />}
            <label className={`check${open.ig_comments ? '' : ' soon'}`}><input type="checkbox" disabled={!open.ig_comments || !p.ig_id} checked={open.ig_comments && p.ig_comments_enabled} onChange={(e) => patch(p.id, { ig_comments_enabled: e.target.checked })} />{t('mp.ig')}{!open.ig_comments && <span className="soon-tag">{t('int.state.soon')}</span>}</label>
            {open.ig_comments && p.ig_id && p.ig_comments_enabled && <Destination value={p.ig_comments_mode} onChange={(v) => patch(p.id, { ig_comments_mode: v })} />}
            <label className={`check${open.messages ? '' : ' soon'}`}><input type="checkbox" disabled={!open.messages || !p.ig_id} checked={open.messages && p.ig_messages_enabled} onChange={(e) => patch(p.id, { ig_messages_enabled: e.target.checked })} />{t('mp.igMessages')}{!open.messages && <span className="soon-tag">{t('int.state.soon')}</span>}</label>
            {open.messages && p.ig_id && p.ig_messages_enabled && <Destination value={p.ig_messages_mode} onChange={(v) => patch(p.id, { ig_messages_mode: v })} />}
            {(open.ig_comments || open.messages) && (!p.ig_id ? <p className="muted mp-sub">{t('mp.noIg')}</p> : (p.ig_comments_enabled || p.ig_messages_enabled) && <p className="muted mp-sub">{t('mp.igNote')}</p>)}
            <div className="actions">
              <button type="button" className="primary" disabled={!p.dirty} onClick={() => save(p)}>{t('common.save')}</button>
              <div className="spacer" /><button type="button" className="danger" onClick={() => remove(p)}>{t('mp.remove')}</button>
            </div>
          </li>
        ))}
      </ul>
      {posts && (
        <div className="overlay">
          <div className="card modal">
            <button type="button" className="modal-x" onClick={() => setPosts(null)} aria-label={t('common.close')}>✕</button>
            <h2>{t('mp.choosePosts')}</h2>
            <ul className="mp-posts">
              {posts.list.map((post) => {
                const chosen = pages.find((p) => p.id === posts.pageId)?.post_ids || [];
                return (
                  <li key={post.id}>
                    <label className="check"><input type="checkbox" checked={chosen.includes(post.id)}
                      onChange={(e) => patch(posts.pageId, { post_ids: e.target.checked ? [...chosen, post.id] : chosen.filter((x) => x !== post.id) })} />
                      <span dir="auto">{post.message || t('mp.noText')}</span></label>
                    {post.url && <a href={post.url} target="_blank" rel="noreferrer noopener">{t('rv.open')}</a>}
                  </li>
                );
              })}
            </ul>
            <div className="actions"><button type="button" className="primary" onClick={() => setPosts(null)}>{t('common.close')}</button></div>
          </div>
        </div>
      )}
    </section>
  );
}

// Email as a lead source: the company forwards its own mail to a private address; each message waits in the review queue.
function EmailCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/settings/email-intake').then(setF).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!f) return msg ? <div className="error">{msg.text}</div> : null;
  const save = async (e) => {
    e.preventDefault();
    try { setF(await api('/settings/email-intake', { method: 'PUT', body: { enabled: f.enabled, subject_filter: f.subject_filter, mode: f.mode } })); setMsg({ ok: true, text: t('ai.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(f.address); setMsg({ ok: true, text: t('em.copied') }); } catch { setMsg({ ok: false, text: f.address }); } };
  return (
    <section className="card">
      <h2>{t('int.email')}</h2>
      <p className="muted">{t('em.help')}</p>
      {!f.available ? <p className="error">{t('em.notReady')}</p> : (
        <form onSubmit={save}>
          <label>{t('em.address')}
            <span className="copy-row"><input dir="ltr" readOnly value={f.address} onFocus={(e) => e.target.select()} /><button type="button" onClick={copy}>{t('em.copy')}</button></span>
          </label>
          <ol className="steps">
            <li>{t('em.step1')}</li><li>{t('em.step2')}</li><li>{t('em.step3')}</li>
          </ol>
          <label className="check"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />{t('em.enabled')}</label>
          <label>{t('mp.leadsTo')}
            <select value={f.mode || 'review'} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="review">{t('mp.toReview')}</option><option value="pipeline">{t('mp.toPipeline')}</option></select>
          </label>
          <label>{t('em.filter')}<input value={f.subject_filter} onChange={(e) => setF({ ...f, subject_filter: e.target.value })} placeholder={t('em.filterHint')} maxLength={120} /></label>
          {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
          <button className="primary">{t('common.save')}</button>
        </form>
      )}
    </section>
  );
}

// The company's own Claude key and what the assistant should know. The key is write-only: it is never shown again.
const AI_MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'];
function AiCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/settings/ai').then((a) => setF({ ...a, api_key: '' })).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!f) return null;
  const save = async (e) => {
    e.preventDefault();
    try {
      const a = await api('/settings/ai', { method: 'PUT', body: { enabled: f.enabled, model: f.model, instructions: f.instructions, ...(f.api_key ? { api_key: f.api_key } : {}) } });
      setF({ ...a, api_key: '' }); setMsg({ ok: true, text: t('ai.saved') });
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('ai.title')}</h2>
      <p className="muted">{t('ai.help')}</p>
      {!f.allowed ? <p className="error">{t('ai.notInPlan')}</p> : (
        <form onSubmit={save}>
          <label className="check"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} />{t('ai.enabled')}</label>
          <div className="row">
            <label>{t('ai.model')}
              <select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })}>
                {[...new Set([...AI_MODELS, f.model])].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label>{t('ai.key')}<input type="password" dir="ltr" autoComplete="off" value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} placeholder={f.has_key ? t('ai.keyKept') : 'sk-ant-…'} /></label>
          </div>
          <label>{t('ai.instructions')}<textarea rows="7" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} placeholder={t('ai.instructionsHint')} maxLength={8000} /></label>
          {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
          <button className="primary">{t('common.save')}</button>
        </form>
      )}
    </section>
  );
}

function DistributionCard({ can }) {
  const [cfg, setCfg] = useState(null);
  const [users, setUsers] = useState([]);
  const [newSource, setNewSource] = useState('whatsapp');
  const [msg, setMsg] = useState(null);
  useEffect(() => { Promise.all([api('/settings/distribution'), api('/users')]).then(([c, u]) => { setCfg(c); setUsers(u); }).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!cfg) return null;
  const edit = can('settings.manage');
  const save = async (e) => {
    e.preventDefault();
    try { setCfg(await api('/settings/distribution', { method: 'PUT', body: cfg })); setMsg({ ok: true, text: t('dist.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const sources = Object.keys(cfg.by_source || {});
  return (
    <section className="card">
      <h2>{t('dist.title')}</h2>
      <p className="muted">{t('dist.help')}</p>
      <form onSubmit={save}>
        <fieldset disabled={!edit}>
          {['manual', 'auto'].map((m) => (
            <label key={m} className="check"><input type="radio" name="dist-mode" checked={cfg.mode === m} onChange={() => setCfg({ ...cfg, mode: m })} />{t(`dist.${m}`)}</label>
          ))}
          {cfg.mode === 'auto' && (
            <>
              <label className="spaced-top">{t('dist.method')}
                <select value={cfg.method} onChange={(e) => setCfg({ ...cfg, method: e.target.value })}>
                  <option value="round_robin">{t('dist.round_robin')}</option><option value="least_open">{t('dist.least_open')}</option>
                </select>
              </label>
              <div className="form-section">{t('dist.pool')}</div>
              <p className="muted">{t('dist.poolHelp')}</p>
              <UserChecks users={users} value={cfg.pool} onChange={(pool) => setCfg({ ...cfg, pool })} />
              <div className="form-section">{t('dist.bySource')}</div>
              {sources.map((src) => (
                <div key={src} className="source-rule">
                  <div className="side-head"><strong>{sourceLabel(src)}</strong>
                    <button type="button" className="danger" onClick={() => { const b = { ...cfg.by_source }; delete b[src]; setCfg({ ...cfg, by_source: b }); }}>{t('common.delete')}</button>
                  </div>
                  <UserChecks users={users} value={cfg.by_source[src]} onChange={(v) => setCfg({ ...cfg, by_source: { ...cfg.by_source, [src]: v } })} />
                </div>
              ))}
              <div className="row">
                <select className="filter" value={newSource} onChange={(e) => setNewSource(e.target.value)}>
                  {SOURCES.filter((x) => !sources.includes(x)).map((x) => <option key={x} value={x}>{sourceLabel(x)}</option>)}
                </select>
                <button type="button" onClick={() => !sources.includes(newSource) && setCfg({ ...cfg, by_source: { ...cfg.by_source, [newSource]: [] } })}>{t('dist.addSource')}</button>
              </div>
              <p className="muted spaced-top">{t('dist.skipNote')}</p>
            </>
          )}
        </fieldset>
        {edit && <div className="actions"><button className="primary">{t('common.save')}</button></div>}
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

// The company's own quote document: sections in order, each written in the editor; prices are always calculated.
function CompanyCard() {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api('/settings/company').then(setF).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try { const saved = await api('/settings/company', { method: 'PUT', body: f }); setWeekStart(saved.week_start); setF(saved); setMsg({ ok: true, text: t('smtp.saved') }); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  return (
    <section className="card">
      <h2>{t('co.card')}</h2>
      <p className="muted">{t('co.cardHelp')}</p>
      <form onSubmit={save}>
        <div className="row">
          <label>{t('co.name')}<input value={f.name} onChange={set('name')} /></label>
          <label>{t('q.taxNumber')}<input dir="ltr" value={f.tax_number} onChange={set('tax_number')} /></label>
          <label>{t('co.cr')}<input dir="ltr" value={f.cr_number || ''} onChange={set('cr_number')} maxLength={60} /></label>
          <label>{t('co.signatory')}<input value={f.signatory || ''} onChange={set('signatory')} maxLength={160} /></label>
        </div>
        <label>{t('co.address')}<input value={f.address} onChange={set('address')} /></label>
        <div className="row">
          <label>{t('co.nameEn')}<input dir="ltr" value={f.name_en || ''} onChange={set('name_en')} maxLength={160} /></label>
          <label>{t('co.addressEn')}<input dir="ltr" value={f.address_en || ''} onChange={set('address_en')} maxLength={300} /></label>
          <label>{t('co.signatoryEn')}<input dir="ltr" value={f.signatory_en || ''} onChange={set('signatory_en')} maxLength={160} /></label>
        </div>
        <div className="form-section">{t('co.contact')}</div>
        <p className="muted cust-hint">{t('co.contactHelp')}</p>
        <div className="row">
          <label>{t('cust.liaisonName')}<input value={f.contact_name || ''} onChange={set('contact_name')} maxLength={160} /></label>
          <label>{t('cust.liaisonPhone')}<input dir="ltr" value={f.contact_phone || ''} onChange={set('contact_phone')} maxLength={40} /></label>
          <label>{t('cust.liaisonEmail')}<input dir="ltr" value={f.contact_email || ''} onChange={set('contact_email')} maxLength={200} /></label>
        </div>
        <label>{t('co.bank')}<textarea rows="4" value={f.bank || ''} onChange={set('bank')} maxLength={1500} placeholder={t('cs.bankEx')} /><small className="muted">{t('co.bankHelp')}</small></label>
        <div className="row">
          <label>{t('lead.phone')}<input dir="ltr" value={f.phone} onChange={set('phone')} /></label>
          <label>{t('lead.email')}<input dir="ltr" value={f.email} onChange={set('email')} /></label>
        </div>
        <div className="row">
          <label>{t('q.currency')}<input dir="ltr" value={f.currency} onChange={set('currency')} maxLength={8} required /></label>
          <label>{t('co.defaultTax')}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={f.tax_rate} onChange={set('tax_rate')} /></label>
        </div>
        <label>{t('co.terms')}<textarea rows="3" value={f.quote_terms} onChange={set('quote_terms')} /></label>
        <label>{t('co.termsEn')}<textarea rows="3" dir="ltr" value={f.quote_terms_en || ''} onChange={set('quote_terms_en')} /></label>
        <label className="week-start">{t('co.weekStart')}
          <select value={f.week_start ?? 0} onChange={(e) => setF({ ...f, week_start: Number(e.target.value) })}>
            {[6, 0, 1].map((d) => <option key={d} value={d}>{t(`wd.${d}`)}</option>)}
          </select>
          <small className="muted">{t('co.weekStartHelp')}</small>
        </label>
        <div className="actions"><button className="primary">{t('common.save')}</button></div>
      </form>
      {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
    </section>
  );
}

export default function SettingsPage({ can, startTab }) {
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

  const tabs = [
    ['integrations', true],
    ['subscription', can('settings.manage')],
    ['company', can('settings.manage')],
    ['quoteTemplate', can('settings.manage')],
    ['contractTemplate', can('settings.manage')],
    ['distribution', can('settings.manage')],
    ['fields', can('settings.manage')],
  ].filter(([, ok]) => ok).map(([k]) => k);
  const [tab, setTab] = useState(tabs.includes(startTab) ? startTab : 'integrations');
  useEffect(() => { setHelpSettingsTab(tab); }, [tab]); // the help button above follows the open tab

  return (
    <div className="page">
      {tabs.length > 1 && (
        <nav className="subnav" aria-label={t('nav.settings')}>
          {tabs.map((k) => <button key={k} type="button" className={tab === k ? 'active' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{t(`set.tab.${k}`)}</button>)}
        </nav>
      )}
      {error && <div className="error">{error}</div>}
      {tab === 'integrations' && <Integrations can={can} />}
      {tab === 'subscription' && <SubscriptionPanel />}
      {tab === 'distribution' && <DistributionCard can={can} />}
      {tab === 'company' && <><BrandingCard /><CompanyCard /></>}
      {tab === 'quoteTemplate' && <QuoteSettings />}
      {tab === 'contractTemplate' && <ContractSettings />}
      {tab === 'fields' && (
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
