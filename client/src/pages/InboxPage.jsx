import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnPulse, pulseNow } from '../lib/pulse.js';
import { api, blobUrl } from '../lib/api.js';
import { t, initials, relTime, timeOnly, dateOnly, dayKey, getLang } from '../lib/i18n.js';

const paramCount = (body) => new Set([...(body || '').matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size;

// Loads an attachment through the authenticated API and shows it according to its kind.
function Media({ message }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made; let cancelled = false;
    blobUrl(`/messages/${message.id}/media`).then((u) => { made = u; if (!cancelled) setUrl(u); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [message.id]);
  const label = t(`wa.media.${message.type}`);
  if (failed) return <div className="media-note">{label} · {t('wa.mediaFailed')}</div>;
  if (!url) return <div className="media-note">{label} · {t('wa.mediaLoading')}</div>;
  if (message.type === 'image' || message.type === 'sticker') return <a href={url} target="_blank" rel="noreferrer"><img className="media-img" src={url} alt={label} /></a>;
  if (message.type === 'audio') return <audio className="media-audio" controls src={url} />;
  if (message.type === 'video') return <video className="media-img" controls src={url} />;
  return <a className="media-file" href={url} download={message.media_name || 'file'}>{message.media_name || label} · {t('wa.download')}</a>;
}

// embedded = shown inside a deal card: the card already names the person, so the header is left out.
export function Thread({ conv, users, can, onChanged, embedded = false }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [templates, setTemplates] = useState(null);
  const [tpl, setTpl] = useState('');
  const [params, setParams] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const end = useRef(null);
  const count = useRef(0);

  const load = useCallback(() => api(`/conversations/${conv.id}/messages`).then((d) => {
    setData(d);
    if (d.messages.length !== count.current) { count.current = d.messages.length; pulseNow(); /* opening or receiving marks them read: let the menu count follow */ setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 0); }
  }).catch((e) => setError(e.message)), [conv.id]);

  useEffect(() => { setData(null); count.current = 0; setError(''); setText(''); load(); const id = setInterval(() => { if (!document.hidden) load(); }, 20000); return () => clearInterval(id); }, [load]); // the slow timer only keeps the delivered/read ticks fresh
  useOnPulse('inbox', load); // a new message reloads the open conversation at once
  // Templates are only needed (and fetched from Meta) when free text is not allowed.
  useEffect(() => { if (data && !data.window_open && templates === null) api('/whatsapp/templates').then((all) => setTemplates(all.filter((x) => x.status === 'APPROVED'))).catch(() => setTemplates([])); }, [data]);

  const send = async (body) => {
    setBusy(true); setError('');
    try { await api(`/conversations/${conv.id}/messages`, { method: 'POST', body }); setText(''); await load(); onChanged(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  // The assistant drafts into the box and refreshes its assessment; the agent edits and sends.
  const askAi = async () => {
    setThinking(true); setError('');
    try { const r = await api(`/conversations/${conv.id}/ai`, { method: 'POST', body: { lang: getLang() } }); if (r.reply) setText(r.reply); await load(); onChanged(); }
    catch (err) { setError(err.message); } finally { setThinking(false); }
  };
  const chosen = templates?.find((x) => `${x.name}|${x.language}` === tpl);
  const sendTemplate = () => send({ template: { name: chosen.name, language: chosen.language, body: chosen.body, params: params.slice(0, paramCount(chosen.body)) } });

  let lastDay = '';
  return (
    <section className="thread">
      {!embedded && (
      <header className="thread-head">
        <span className="avatar">{initials(conv.contact_name)}</span>
        <div className="thread-who"><strong>{conv.contact_name}</strong><small className="muted num" dir="ltr">{conv.phone}</small></div>
        {data?.deals.map((d) => <span key={d.id} className={`badge stage-${d.stage_kind}`}>{d.title} · {d.stage_name}</span>)}
        <div className="spacer" />
        {can('leads.assign') && (
          <select className="filter" value={conv.assigned_to || ''} aria-label={t('wa.assignee')}
            onChange={(e) => api(`/conversations/${conv.id}`, { method: 'PATCH', body: { assigned_to: e.target.value || null } }).then(onChanged).catch((err) => setError(err.message))}>
            <option value="">{t('pipe.unassigned')}</option>
            {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </header>
      )}

      <div className="bubbles">
        {data?.messages.map((m) => {
          const day = dayKey(m.created_at);
          const showDay = day !== lastDay; lastDay = day;
          return (
            <div key={m.id} className="bubble-wrap">
              {showDay && <div className="day-sep">{dateOnly(m.created_at)}</div>}
              <div className={`bubble ${m.direction} ${m.status === 'failed' ? 'failed' : ''}`}>
                {m.has_media && <Media message={m} />}
                {(m.body || !m.has_media) && <div className="bubble-body">{m.body || `[${m.type}]`}</div>}
                <div className="bubble-meta">
                  {m.direction === 'out' && <span>{m.source === 'app' ? t('wa.fromApp') : m.sent_by_name}</span>}
                  <span dir="ltr">{timeOnly(m.created_at)}</span>
                  {m.direction === 'out' && m.source === 'api' && m.status && <span>{t(`wa.status.${m.status}`)}</span>}
                </div>
                {m.error && <div className="bubble-error">{m.error}</div>}
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      {data?.ai?.summary && (
        <aside className="ai-note">
          {data.ai.rating && <span className={`badge ai-${data.ai.rating}`}>{t(`ai.${data.ai.rating}`)}</span>}
          <span>{data.ai.summary}</span>
          {data.ai.next_step && <span className="ai-next"><b>{t('ai.next')}</b> {data.ai.next_step}</span>}
        </aside>
      )}
      {error && <div className="error">{error}</div>}
      {data && can('leads.edit') && (data.window_open ? (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }); }}>
          <textarea rows="2" placeholder={t('wa.write')} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim() && !busy) send({ text }); } }} />
          {data.ai?.on && <button type="button" disabled={thinking} onClick={askAi} title={t('ai.suggestHelp')}>{thinking ? t('ai.thinking') : t('ai.suggest')}</button>}
          <button className="primary" disabled={busy || !text.trim()}>{t('wa.send')}</button>
        </form>
      ) : (
        <div className="composer template">
          <p className="window-note">{data.messages.some((m) => m.direction === 'in') ? t('wa.windowClosed') : t('wa.neverWrote')}</p>
          {data.ai?.on && data.messages.some((m) => m.direction === 'in') && <button type="button" className="link" disabled={thinking} onClick={askAi}>{thinking ? t('ai.thinking') : t('ai.assess')}</button>}
          {templates?.length === 0 ? <p className="muted">{t('wa.noTemplates')}</p> : (
            <div className="row">
              <label>{t('wa.template')}
                <select value={tpl} onChange={(e) => { setTpl(e.target.value); setParams([]); }}>
                  <option value="">—</option>
                  {(templates || []).map((x) => <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`}>{x.name} ({x.language})</option>)}
                </select>
              </label>
              {chosen && Array.from({ length: paramCount(chosen.body) }, (_, i) => (
                <label key={i}>{t('wa.param')} {i + 1}<input value={params[i] || ''} onChange={(e) => { const p = [...params]; p[i] = e.target.value; setParams(p); }} /></label>
              ))}
              <button className="primary" disabled={busy || !chosen} onClick={sendTemplate}>{t('wa.sendTemplate')}</button>
            </div>
          )}
          {chosen && <p className="muted tpl-preview">{chosen.body}</p>}
        </div>
      ))}
    </section>
  );
}

function StartModal({ onClose, onStarted }) {
  const [q, setQ] = useState('');
  const [contacts, setContacts] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { const timer = setTimeout(() => api(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((all) => setContacts(all.filter((c) => c.phone).slice(0, 30))).catch(() => {}), 200); return () => clearTimeout(timer); }, [q]);
  const start = (c) => api('/conversations', { method: 'POST', body: { contact_id: c.id } }).then((r) => onStarted(r.id)).catch((e) => setError(e.message));
  return (
    <div className="overlay">
      <div className="card modal small" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('wa.startTitle')}</h2>
        <input placeholder={t('con.search')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <p className="muted spaced-top">{t('wa.chooseContact')}</p>
        {error && <div className="error">{error}</div>}
        <div className="pick-list">
          {contacts.map((c) => <button key={c.id} className="conv" onClick={() => start(c)}><span className="avatar small">{initials(c.name)}</span><span className="conv-main"><strong>{c.name}</strong><small className="muted num" dir="ltr">{c.phone}</small></span></button>)}
        </div>
        <div className="actions"><button onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </div>
  );
}

export default function InboxPage({ can, goTo, openId, onOpened }) {
  const [status, setStatus] = useState(null);
  const [convs, setConvs] = useState([]);
  const [users, setUsers] = useState([]);
  const [activeId, setActiveId] = useState(openId || null);
  const [search, setSearch] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/conversations${search ? `?q=${encodeURIComponent(search)}` : ''}`).then(setConvs).catch((e) => setError(e.message)), [search]);
  useEffect(() => { api('/whatsapp/connection').then(setStatus).catch((e) => setError(e.message)); api('/users').then(setUsers).catch(() => {}); }, []);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  useOnPulse('inbox', load); // the list reloads when a message arrives, not on a timer

  // Arriving from a deal or contact screen: open that conversation once.
  useEffect(() => { if (openId) { setActiveId(openId); onOpened?.(); } }, [openId]);

  if (status && !status.connected) {
    return (
      <div className="card empty-state">
        <p>{t('wa.notConnected')}</p>
        {can('integrations.manage') && <button className="primary" onClick={() => goTo('settings')}>{t('nav.settings')}</button>}
      </div>
    );
  }
  const active = convs.find((c) => c.id === activeId);
  return (
    <div className={`inbox ${active ? 'has-active' : ''}`}>
      <aside className="conv-list card">
        <div className="conv-tools">
          <input placeholder={t('wa.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button onClick={() => setStarting(true)}>{t('wa.new')}</button>
        </div>
        {error && <div className="error">{error}</div>}
        {convs.length === 0 && <p className="muted pad">{t('wa.empty')}</p>}
        {convs.map((c) => (
          <button key={c.id} className={`conv ${c.id === activeId ? 'active' : ''}`} onClick={() => setActiveId(c.id)}>
            <span className="avatar">{initials(c.contact_name)}</span>
            <span className="conv-main">
              <span className="conv-top"><strong>{c.contact_name}</strong><small className="muted">{relTime(c.last_message_at)}</small></span>
              <span className="conv-bottom"><span className="conv-preview">{c.last_preview}</span>{c.unread > 0 && c.id !== activeId && <span className="unread">{c.unread}</span>}</span>
            </span>
          </button>
        ))}
      </aside>
      {active
        ? <div className="thread-col"><button className="link back" onClick={() => setActiveId(null)}>‹ {t('nav.inbox')}</button><Thread key={active.id} conv={active} users={users} can={can} onChanged={load} /></div>
        : <div className="card empty-state thread-col"><p className="muted">{t('wa.pick')}</p></div>}
      {starting && <StartModal onClose={() => setStarting(false)} onStarted={async (id) => { setStarting(false); await load(); setActiveId(id); }} />}
    </div>
  );
}
