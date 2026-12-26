import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateOnly, dateTime, relTime, getLang } from '../lib/i18n.js';
import { COUNTRIES } from '../lib/countries.js';

// The platform's page about one company: how it signed up, what it uses, what it connected, its people and its log.
const countryName = (code) => { const c = COUNTRIES.find((x) => x.code === code); return c ? (getLang() === 'ar' ? c.ar : c.en) : code || '—'; };
const mb = (n) => `${(Number(n || 0) / 1048576).toFixed(1)} MB`;

// One line of the log in words, from what was kept of the event.
function eventText(e) {
  const d = e.detail || {};
  switch (e.kind) {
    case 'signup': return `${t('cd.ev.signup')}${d.country ? ` · ${countryName(d.country)}` : ''}${d.start ? ` · ${t(d.start === 'trial' ? 'cd.startTrial' : 'cd.startApproval')}` : ''}`;
    case 'whatsapp_connected': return `${t('cd.ev.whatsapp_connected')} · ${t(d.how === 'meta' ? 'cd.viaMeta' : 'cd.byHand')}`;
    case 'email_intake': return t(d.enabled ? 'cd.ev.emailOn' : 'cd.ev.emailOff');
    case 'api_key_created': return `${t('cd.ev.api_key_created')}${d.name ? ` · ${d.name}` : ''}`;
    case 'user_added': return `${t('cd.ev.user_added')} · ${d.name || ''} ${d.email ? `<${d.email}>` : ''}`;
    case 'payment_confirmed': case 'payment_rejected': return `${t(`cd.ev.${e.kind}`)} · ${d.ref || ''} · ${d.amount ?? ''} ${d.currency || ''}`;
    case 'platform_update': return `${t('cd.ev.platform_update')} · ${Object.entries(d).map(([k, v]) => `${t(`cd.f.${k}`)}: ${v === null ? '—' : v === true ? '✓' : v === false ? '✗' : k === 'status' ? t(`status.${v}`) : k === 'plan_id' ? t('cd.changed') : v}`).join(' · ')}`;
    default: return t(`cd.ev.${e.kind}`);
  }
}

// "Name <email>" as it was kept, shown so the address reads correctly inside Arabic text.
function Actor({ text }) {
  const m = /^(.*?)\s*<([^>]+)>$/.exec(text || '');
  if (!m) return text || null;
  return <>{m[1]}{m[1] ? ' · ' : ''}<span dir="ltr">{m[2]}</span></>;
}

export default function CompanyDetail({ id, onClose }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState('overview');
  const [logins, setLogins] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api(`/platform/tenants/${id}${logins ? '?logins=1' : ''}`).then(setD).catch((e) => setError(e.message)); }, [id, logins]);

  const c = d?.company; const s = d?.stats; const g = d?.integrations;
  const state = c && (c.status !== 'active' ? t(`status.${c.status}`) : c.expired ? t('plat.expired') : c.paid_until ? `${t('cd.paidUntil')} ${dateOnly(c.paid_until)}` : c.trial_ends_at ? `${t('cd.trialUntil')} ${dateOnly(c.trial_ends_at)}` : t('status.active'));
  const on = (ok, text) => <span className={`badge ${ok ? 'int-on' : 'int-off'}`}>{text}</span>;
  return (
    <div className="overlay">
      <div className="card modal large company-detail">
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        {error && <p className="error">{error}</p>}
        {!d ? !error && <p className="muted">…</p> : (
          <>
            <h2>{c.name}</h2>
            <p className="muted cd-sub">{c.plan_name || t('plat.noPlan')} · {state} · {countryName(c.country)}</p>
            <div className="seg cd-tabs" role="tablist">
              {[['overview', t('cd.overview')], ['users', `${t('cd.users')} (${d.users.length})`], ['log', t('cd.log')]].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
              ))}
            </div>

            {tab === 'overview' && (
              <>
                <h3>{t('cd.signup')}</h3>
                <dl className="cd-facts">
                  <div><dt>{t('cd.registered')}</dt><dd>{dateTime(c.created_at)}</dd></div>
                  <div><dt>{t('cd.owner')}</dt><dd>{d.owner?.name} · <span dir="ltr">{d.owner?.email}</span></dd></div>
                  <div><dt>{t('cd.phone')}</dt><dd>{c.phone ? <><span dir="ltr">{c.phone}</span> · <a href={`https://wa.me/${c.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">{t('cd.whatsapp')}</a></> : '—'}</dd></div>
                  <div><dt>{t('cd.emailConfirm')}</dt><dd>{d.owner?.email_verified
                    ? <>{on(true, t('cd.confirmed'))} {d.owner.email_verified_at ? dateTime(d.owner.email_verified_at) : <span className="muted">{t('cd.noDate')}</span>}</>
                    : on(false, t('cd.notConfirmed'))}</dd></div>
                  <div><dt>{t('land.country')}</dt><dd>{countryName(c.country)}{d.signup?.ip ? <span className="muted" dir="ltr"> · IP {d.signup.ip}</span> : null}</dd></div>
                  <div><dt>{t('cd.lastLogin')}</dt><dd>{d.owner?.last_login_at ? dateTime(d.owner.last_login_at) : '—'}</dd></div>
                  <div><dt>{t('cd.lastSeen')}</dt><dd>{c.last_seen_at ? relTime(c.last_seen_at) : '—'}</dd></div>
                </dl>

                <h3>{t('cd.usage')}</h3>
                <ul className="stat-row">
                  <li><b>{s.users}{c.max_users != null ? <small> / {c.max_users}</small> : null}</b><span>{t('cd.s.users')}{s.users_invited ? ` · ${s.users_invited} ${t('cd.s.invited')}` : ''}</span></li>
                  <li><b>{s.leads}{c.max_leads != null ? <small> / {c.max_leads}</small> : null}</b><span>{t('cd.s.leads')} · {s.leads_30d} {t('cd.s.in30')}</span></li>
                  <li><b>{s.won}</b><span>{t('cd.s.won')} · {s.lost} {t('cd.s.lost')}</span></li>
                  <li><b>{s.customers}</b><span>{t('cd.s.customers')}</span></li>
                  <li><b>{s.contacts}</b><span>{t('cd.s.contacts')}</span></li>
                  <li><b>{s.quotes}</b><span>{t('cd.s.quotes')}</span></li>
                  <li><b>{s.contracts}</b><span>{t('cd.s.contracts')}</span></li>
                  <li><b>{s.tasks}</b><span>{t('cd.s.tasks')}</span></li>
                  <li><b>{s.messages_30d}</b><span>{t('cd.s.messages')}</span></li>
                  <li><b>{s.intake_30d}</b><span>{t('cd.s.intake')}</span></li>
                  <li><b>{s.logins_30d}</b><span>{t('cd.s.logins')}</span></li>
                  <li><b className="cd-small">{mb(s.library_used)}</b><span>{t('cd.s.library')} / {c.library_mb} MB</span></li>
                </ul>

                <h3>{t('cd.integrations')}</h3>
                <table className="cd-int"><tbody>
                  <tr><th>{t('cd.i.whatsapp')}</th><td>{on(g.whatsapp.connected, t(g.whatsapp.connected ? 'cd.on' : 'cd.off'))}</td>
                    <td>{g.whatsapp.connected && <><span dir="ltr">{g.whatsapp.number}</span> · {t(g.whatsapp.mode === 'coexistence' ? 'cd.withApp' : 'cd.apiOnly')}</>}</td></tr>
                  <tr><th>{t('cd.i.facebook')}</th><td>{on(g.meta.pages > 0, g.meta.pages > 0 ? `${g.meta.pages} ${t('cd.pages')}` : t('cd.off'))}</td>
                    <td>{g.meta.list.map((p) => p.name).join('، ')}</td></tr>
                  <tr><th>{t('cd.i.instagram')}</th><td>{on(g.meta.instagram > 0, g.meta.instagram > 0 ? `${g.meta.instagram}` : t('cd.off'))}</td>
                    <td dir="ltr">{g.meta.list.filter((p) => p.ig_username).map((p) => `@${p.ig_username}`).join(', ')}</td></tr>
                  <tr><th>{t('cd.i.email')}</th><td>{on(g.email_intake, t(g.email_intake ? 'cd.on' : 'cd.off'))}</td><td /></tr>
                  <tr><th>{t('cd.i.ai')}</th><td>{on(g.ai, t(g.ai ? 'cd.on' : 'cd.off'))}</td><td /></tr>
                  <tr><th>{t('cd.i.api')}</th><td>{on(g.api.keys > 0, g.api.keys > 0 ? `${g.api.keys} ${t('cd.keys')}` : t('cd.off'))}</td>
                    <td>{g.api.last_used ? `${t('cd.lastUsed')} ${relTime(g.api.last_used)}` : ''}</td></tr>
                </tbody></table>
                <p className="muted cd-setup">{t('cd.setup')}: {[['company', 'cd.su.company'], ['branding', 'cd.su.branding'], ['quote_template', 'cd.su.quote'], ['contract_template', 'cd.su.contract']]
                  .map(([k, label]) => `${g.setup[k] ? '✓' : '✗'} ${t(label)}`).join('  ·  ')}</p>
              </>
            )}

            {tab === 'users' && (
              <div className="table-wrap"><table>
                <thead><tr><th>{t('team.name')}</th><th>{t('lead.email')}</th><th>{t('team.role')}</th><th>{t('cd.state')}</th><th>{t('cd.lastLogin')}</th><th>{t('plat.created')}</th></tr></thead>
                <tbody>{d.users.map((u) => (
                  <tr key={u.id}><td>{u.name}</td><td dir="ltr">{u.email}</td><td>{u.role}</td>
                    <td>{!u.is_active ? on(false, t('cd.u.off')) : u.invite_pending ? on(false, t('cd.u.invited')) : u.email_verify_pending ? on(false, t('cd.notConfirmed')) : on(true, t('status.active'))}</td>
                    <td className="muted">{u.last_login_at ? relTime(u.last_login_at) : '—'}</td><td className="muted">{dateOnly(u.created_at)}</td></tr>
                ))}</tbody>
              </table></div>
            )}

            {tab === 'log' && (
              <>
                <label className="check cd-logins"><input type="checkbox" checked={logins} onChange={(e) => setLogins(e.target.checked)} />{t('cd.showLogins')}</label>
                {d.events.length === 0 ? <p className="muted">{t('cd.noEvents')}</p> : (
                  <ul className="cd-log">{d.events.map((e) => (
                    <li key={e.id}><span className="cd-when" title={dateTime(e.created_at)}>{dateTime(e.created_at)}</span>
                      <span className="cd-what">{eventText(e)}{e.detail?.backfilled ? <small className="muted"> ({t('cd.backfilled')})</small> : null}</span>
                      <span className="muted cd-who"><Actor text={e.actor} />{e.ip ? <span className="cd-ip" dir="ltr">IP {e.ip}</span> : null}</span></li>
                  ))}</ul>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
