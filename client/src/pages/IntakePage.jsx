import { useCallback, useEffect, useState } from 'react';
import { useOnPulse } from '../lib/pulse.js';
import { api, download } from '../lib/api.js';
import { t, relTime } from '../lib/i18n.js';
import Icon from '../lib/icons.jsx';

const CHANNEL_ICON = { email: 'mail', facebook_comment: 'megaphone', facebook_lead: 'megaphone', instagram_comment: 'camera', instagram_lead: 'camera', messenger: 'inbox', instagram_message: 'inbox', api: 'plug' };

// Complete what the channel did not give, then choose where the deal starts.
function ConvertModal({ item, can, onClose, onDone }) {
  const [f, setF] = useState({ name: item.name || '', phone: item.phone || '', email: item.email || '', company: '', pipeline_id: '', stage_id: '', owner_id: '' });
  const [pipelines, setPipelines] = useState([]);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([api('/pipelines'), can('leads.assign') ? api('/users') : []]).then(([p, u]) => {
      setPipelines(p); setUsers(u);
      setF((cur) => ({ ...cur, pipeline_id: p[0]?.id || '', stage_id: p[0]?.stages[0]?.id || '' }));
    }).catch((e) => setError(e.message));
  }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const stages = pipelines.find((p) => p.id === f.pipeline_id)?.stages || [];
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api(`/intake/${item.id}/convert`, { method: 'POST', body: { name: f.name, phone: f.phone || null, email: f.email || null, company: f.company || null,
        stage_id: f.stage_id || undefined, ...(can('leads.assign') && f.owner_id ? { owner_id: f.owner_id } : {}) } });
      onDone();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="overlay">
      <form className="card modal" onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('rv.convert')}</h2>
        <div className="row">
          <label>{t('lead.name')}<input value={f.name} onChange={set('name')} required autoFocus /></label>
          <label>{t('lead.phone')}<input dir="ltr" value={f.phone} onChange={set('phone')} /></label>
        </div>
        <div className="row">
          <label>{t('lead.email')}<input dir="ltr" type="email" value={f.email} onChange={set('email')} /></label>
          <label>{t('lead.company')}<input value={f.company} onChange={set('company')} /></label>
        </div>
        <div className="row">
          {pipelines.length > 1 && (
            <label>{t('rv.pipeline')}
              <select value={f.pipeline_id} onChange={(e) => setF({ ...f, pipeline_id: e.target.value, stage_id: pipelines.find((p) => p.id === e.target.value)?.stages[0]?.id || '' })}>
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          <label>{t('rv.stage')}<select value={f.stage_id} onChange={set('stage_id')}>{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {can('leads.assign') && (
            <label>{t('lead.owner')}
              <select value={f.owner_id} onChange={set('owner_id')}>
                <option value="">{t('rv.me')}</option>
                {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="muted">{t('rv.keeps')}</p>
        {error && <div className="error">{error}</div>}
        <div className="actions"><button className="primary" disabled={busy}>{t('rv.convert')}</button><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </form>
    </div>
  );
}

// Everyone who reached the company through a comment or an email waits here until someone decides.
export default function IntakePage({ can, onChanged }) {
  const [status, setStatus] = useState('new');
  const [data, setData] = useState(null);
  const [converting, setConverting] = useState(null);
  const [open, setOpen] = useState({}); // which long messages are expanded
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await api(`/intake?status=${status}`)); setError(''); onChanged?.(); } catch (err) { setError(err.message); }
  }, [status]);
  useEffect(() => { setData(null); load(); }, [load]);
  useOnPulse('intake', load); // something new arrived: show it without a manual refresh
  const act = (id, what) => api(`/intake/${id}/${what}`, { method: 'POST' }).then(load).catch((e) => setError(e.message));

  return (
    <div className="page">
      <div className="toolbar">
        <div className="seg">
          {['new', 'converted', 'ignored'].map((s) => (
            <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>{t(`rv.status.${s}`)}{s === 'new' && data?.waiting ? ` (${data.waiting})` : ''}</button>
          ))}
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {data && data.items.length === 0 && (
        <section className="card empty-state"><h2>{t(`rv.empty.${status}`)}</h2>{status === 'new' && <p className="muted">{t('rv.emptyHelp')}</p>}</section>
      )}
      <ul className="rv-list">
        {data?.items.map((it) => (
          <li key={it.id} className="card rv-item">
            <span className={`int-icon tone-${it.channel === 'email' ? 'sky' : it.channel.startsWith('instagram') ? 'pink' : 'blue'}`}><Icon name={CHANNEL_ICON[it.channel] || 'plug'} size={20} /></span>
            <div className="rv-main">
              {/* Name and actions share the first line, so the buttons are reachable however long the message is. */}
              <div className="rv-head">
                <strong dir="auto">{it.name || t('rv.unknown')}</strong>
                <span className="badge stage-open">{t(`rv.ch.${it.channel}`)}</span>
                {it.messages > 1 && <span className="badge">{it.messages} {t('rv.messages')}</span>}
                <span className="muted rv-time">{relTime(it.updated_at)}</span>
                <span className="rv-actions">
                  {it.status === 'new' && <button className="primary" onClick={() => setConverting(it)}>{t('rv.convert')}</button>}
                  {it.status === 'new' && <button onClick={() => act(it.id, 'ignore')}>{t('rv.ignore')}</button>}
                  {it.status === 'ignored' && <button onClick={() => act(it.id, 'restore')}>{t('rv.restore')}</button>}
                </span>
              </div>
              <div className="rv-contact">
                {it.email && <span dir="ltr">{it.email}</span>}{it.phone && <span dir="ltr">{it.phone}</span>}
              </div>
              {(it.source_label || it.source_url) && (
                <p className="rv-source">{t('rv.from')}: <bdi>{it.source_label}</bdi>{' '}
                  {it.source_url && <a href={it.source_url} target="_blank" rel="noreferrer noopener">{t('rv.open')}</a>}</p>
              )}
              {it.body && (
                <>
                  <p className={`rv-body${open[it.id] ? ' open' : ''}`} dir="auto">{it.body}</p>
                  {(it.body.length > 220 || it.body.split('\n').length > 3) && (
                    <button type="button" className="link" onClick={() => setOpen({ ...open, [it.id]: !open[it.id] })}>{open[it.id] ? t('rv.less') : t('rv.more')}</button>
                  )}
                </>
              )}
              {it.files?.length > 0 && (
                <div className="rv-files">
                  {it.files.map((f) => (
                    <button key={f.id} type="button" className="file-chip" onClick={() => download(`/intake/files/${f.id}`, f.name).catch((e) => setError(e.message))}>
                      <Icon name="clip" size={14} /><bdi>{f.name}</bdi><small>{f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</small>
                    </button>
                  ))}
                </div>
              )}
              {it.status !== 'new' && <p className="muted">{t(`rv.status.${it.status}`)}{it.handled_by_name ? ` · ${it.handled_by_name}` : ''}</p>}
            </div>
          </li>
        ))}
      </ul>
      {converting && <ConvertModal item={converting} can={can} onClose={() => setConverting(null)} onDone={() => { setConverting(null); load(); }} />}
    </div>
  );
}
