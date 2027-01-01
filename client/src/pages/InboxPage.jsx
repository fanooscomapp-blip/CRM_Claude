import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnPulse, pulseNow } from '../lib/pulse.js';
import { api, blobUrl } from '../lib/api.js';
import { startChat } from '../lib/wa.js';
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
export function Thread({ conv, users, can, onChanged, embedded = false, several = false, onDeleted }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState('');
  const [templates, setTemplates] = useState(null);
  const [tpl, setTpl] = useState('');
  const [params, setParams] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [opening, setOpening] = useState(false);
  // The assistant's note folds to one line so it never takes the chat's place; open by default only where there is room.
  const [aiOpen, setAiOpen] = useState(() => !embedded && typeof window !== 'undefined' && window.innerHeight >= 800);
  const end = useRef(null);
  const count = useRef(0);

  const load = useCallback(() => api(`/conversations/${conv.id}/messages`).then((d) => {
    setData(d);
    if (d.messages.length !== count.current) { count.current = d.messages.length; pulseNow(); /* opening or receiving marks them read: let the menu count follow */ setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 0); }
  }).catch((e) => setError(e.message)), [conv.id]);

  useEffect(() => { setData(null); count.current = 0; setError(''); setText(''); load(); const id = setInterval(() => { if (!document.hidden) load(); }, 20000); return () => clearInterval(id); }, [load]); // the slow timer only keeps the delivered/read ticks fresh
  useOnPulse('inbox', load); // a new message reloads the open conversation at once
  // Templates are only needed (and fetched from Meta) when free text is not allowed.
  useEffect(() => { if (data && !data.window_open && templates === null) api(`/whatsapp/templates${data.number?.id ? `?number_id=${data.number.id}` : ''}`).then((all) => setTemplates(all.filter((x) => x.status === 'APPROVED'))).catch(() => setTemplates([])); }, [data]);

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
  // "Not a customer": the number stops opening deals and its chat leaves the list (it can be brought back).
  const setIgnored = async (ignored) => {
    if (ignored && !window.confirm(t('wa.ignoreConfirm'))) return;
    setError('');
    try { await api(`/conversations/${conv.id}/ignore`, { method: 'POST', body: { ignored } }); await load(); onChanged(); }
    catch (err) { setError(err.message); }
  };
  // A returning customer's lost deal goes back to work: the same card with its history, in the first open stage.
  const reopen = async () => {
    if (!window.confirm(t('wa.reopenConfirm').replace('{name}', data.previous.title))) return;
    setError('');
    try { await api(`/conversations/${conv.id}/reopen-deal`, { method: 'POST' }); await load(); onChanged(); pulseNow(); }
    catch (err) { setError(err.message); }
  };
  // Delete the whole chat from the CRM (spam, offensive pictures): messages and files go for good.
  const remove = async () => {
    if (!window.confirm(t('wa.deleteConfirm').replace('{name}', conv.contact_name || conv.phone || ''))) return;
    setError('');
    try { await api(`/conversations/${conv.id}`, { method: 'DELETE' }); onDeleted?.(); }
    catch (err) { setError(err.message); }
  };
  const chosen = templates?.find((x) => `${x.name}|${x.language}` === tpl);
  const sendTemplate = () => send({ template: { name: chosen.name, language: chosen.language, body: chosen.body, params: params.slice(0, paramCount(chosen.body)) } });

  let lastDay = '';
  return (
    <section className="thread">
      {!embedded && (
      <header className="thread-head">
        <span className="avatar">{initials(conv.contact_name)}</span>
        <div className="thread-who"><strong>{conv.contact_name}</strong><small className="muted num" dir="ltr">{conv.phone || (conv.wa_username ? `@${conv.wa_username}` : t('wa.hiddenNumber'))}</small></div>
        {data?.deals.map((d) => <span key={d.id} className={`badge stage-${d.stage_kind}`}>{d.title} · {d.stage_name}</span>)}
        {several && data?.number && <span className="conv-number" title={t('wa.number')}>{data.number.label || data.number.display_phone}</span>}
        <div className="spacer" />
        {data?.can_open_deal && can('leads.create') && <button type="button" className={data.previous?.stage_kind === 'lost' ? 'small' : 'primary small'} onClick={() => setOpening(true)}>{t(data.previous ? 'wa.newDeal' : 'wa.openDeal')}</button>}
        {data?.can_open_deal && can('leads.edit') && <button type="button" className="small" onClick={() => setIgnored(true)}>{t('wa.ignore')}</button>}
        {can('leads.delete') && <button type="button" className="small danger" title={t('wa.deleteHelp')} onClick={remove}>{t('wa.delete')}</button>}
        {can('leads.assign') && (
          <select className="filter" value={conv.assigned_to || ''} aria-label={t('wa.assignee')}
            onChange={(e) => api(`/conversations/${conv.id}`, { method: 'PATCH', body: { assigned_to: e.target.value || null } }).then(onChanged).catch((err) => setError(err.message))}>
            <option value="">{t('pipe.unassigned')}</option>
            {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </header>
      )}

      {!embedded && data?.previous && !data.ignored && (
        <div className={`returning-note ${data.previous.stage_kind}`}>
          <span>
            <strong>{t('wa.returning')}</strong>{' '}
            {t(data.previous.stage_kind === 'lost' ? 'wa.prevLost' : 'wa.prevWon')} <bdi>«{data.previous.title}»</bdi>
            {data.previous.closed_at && <> · {new Date(data.previous.closed_at).toLocaleDateString(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</>}
            {data.previous.stage_kind === 'lost' && data.previous.lost_reason_code && <> · {t('lost.reason')}: {t(`lost.r.${data.previous.lost_reason_code}`)}{data.previous.lost_reason ? ` (${data.previous.lost_reason})` : ''}</>}
            {data.previous.owner_name && <> · {t('wa.prevOwner')}: <bdi>{data.previous.owner_name}</bdi></>}
          </span>
          {data.previous.stage_kind === 'lost' && can('leads.edit') && <button type="button" className="small primary" onClick={reopen}>{t('wa.reopenDeal')}</button>}
        </div>
      )}
      {!embedded && data?.ignored && (
        <div className="ignored-note"><span>{t('wa.ignoredNote')}</span>{can('leads.edit') && <button type="button" className="small" onClick={() => setIgnored(false)}>{t('wa.unignore')}</button>}</div>
      )}
      {opening && <OpenDealModal conv={conv} can={can} users={users} onClose={() => setOpening(false)} onDone={async () => { setOpening(false); await load(); onChanged(); }} />}

      <div className="bubbles">
        {timeline(data).map((m) => {
          if (m.opened_at) return <div key={m.id} className="open-sep">{t('wa.openedBy').replace('{name}', m.user_name || '—')} · <span dir="ltr">{timeOnly(m.opened_at)}</span></div>;
          const day = dayKey(m.created_at);
          const showDay = day !== lastDay; lastDay = day;
          return (
            <div key={m.id} className="bubble-wrap">
              {showDay && <div className="day-sep">{dateOnly(m.created_at)}</div>}
              <div className={`bubble ${m.direction} ${m.status === 'failed' ? 'failed' : ''}`}>
                {m.has_media && <Media message={m} />}
                {(m.body || !m.has_media) && <div className="bubble-body">{m.body || `[${m.type}]`}</div>}
                <div className="bubble-meta">
                  {m.direction === 'out' && <span>{m.auto ? t('wa.autoReply') : m.source === 'app' ? t('wa.fromApp') : m.sent_by_name}</span>}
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
        <aside className={`ai-note ${aiOpen ? 'open' : 'folded'}`}>
          <button type="button" className="ai-note-head" aria-expanded={aiOpen} onClick={() => setAiOpen(!aiOpen)}>
            {data.ai.rating && <span className={`badge ai-${data.ai.rating}`}>{t(`ai.${data.ai.rating}`)}</span>}
            <span className="ai-note-title">{aiOpen ? t('ai.noteTitle') : data.ai.summary}</span>
            <span className="ai-note-toggle">{aiOpen ? t('ai.hide') : t('ai.show')}</span>
          </button>
          {aiOpen && (
            <div className="ai-note-body">
              <span>{data.ai.summary}</span>
              {data.ai.next_step && <span className="ai-next"><b>{t('ai.next')}</b> {data.ai.next_step}</span>}
            </div>
          )}
        </aside>
      )}
      {error && <div className="error">{error}</div>}
      {data?.number?.over_limit && <p className="error wa-paused">{t('wa.paused')}</p>}
      {data && can('leads.edit') && !data.number?.over_limit && (data.window_open ? (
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

// Open a deal for the person in this chat: it belongs to whoever opens it (a manager may give it to someone
// on the team) and starts in the stage they choose - the first one unless they pick another.
// The messages with, between them, who first opened each batch of new ones and when.
function timeline(data) {
  if (!data) return [];
  const opens = [...(data.opens || [])];
  const out = [];
  for (const m of data.messages) {
    while (opens.length && new Date(opens[0].opened_at) < new Date(m.created_at)) out.push(opens.shift());
    out.push(m);
  }
  return out.concat(opens);
}

function OpenDealModal({ conv, can, users, onClose, onDone }) {
  const [f, setF] = useState({ name: conv.contact_name || '', pipeline_id: '', stage_id: '', owner_id: '' });
  const [pipelines, setPipelines] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/pipelines').then((p) => { setPipelines(p); setF((cur) => ({ ...cur, pipeline_id: p[0]?.id || '', stage_id: p[0]?.stages[0]?.id || '' })); }).catch((e) => setError(e.message));
  }, []);
  const stages = pipelines.find((p) => p.id === f.pipeline_id)?.stages || [];
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api(`/conversations/${conv.id}/lead`, { method: 'POST', body: { name: f.name.trim() || undefined, stage_id: f.stage_id || undefined, ...(can('leads.assign') && f.owner_id ? { owner_id: f.owner_id } : {}) } });
      onDone();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="overlay">
      <form className="card modal small" onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('wa.openDealTitle')}</h2>
        <p className="muted"><strong>{conv.contact_name}</strong> · <span className="num" dir="ltr">{conv.phone || (conv.wa_username ? `@${conv.wa_username}` : t('wa.hiddenNumber'))}</span></p>
        <label>{t('wa.dealName')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={160} autoFocus /></label>
        {pipelines.length > 1 && (
          <label>{t('rv.pipeline')}
            <select value={f.pipeline_id} onChange={(e) => setF({ ...f, pipeline_id: e.target.value, stage_id: pipelines.find((p) => p.id === e.target.value)?.stages[0]?.id || '' })}>
              {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <label>{t('rv.stage')}<select value={f.stage_id} onChange={(e) => setF({ ...f, stage_id: e.target.value })}>{stages.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}</select></label>
        {can('leads.assign') && (
          <label>{t('lead.owner')}
            <select value={f.owner_id} onChange={(e) => setF({ ...f, owner_id: e.target.value })}>
              <option value="">{t('rv.me')}</option>
              {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <div className="actions"><button type="button" onClick={onClose}>{t('common.cancel')}</button><button className="primary" disabled={busy || !f.stage_id}>{t('wa.openDeal')}</button></div>
      </form>
    </div>
  );
}

function StartModal({ onClose, onStarted }) {
  const [q, setQ] = useState('');
  const [contacts, setContacts] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { const timer = setTimeout(() => api(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((all) => setContacts(all.filter((c) => c.phone).slice(0, 30))).catch(() => {}), 200); return () => clearTimeout(timer); }, [q]);
  const start = (c) => startChat(c.id).then((id) => id && onStarted(id)).catch((e) => setError(e.message)); // with several numbers it asks which one first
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
  const [view, setView] = useState('all'); // all | nodeal (waiting for someone to decide) | ignored
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const [counts, setCounts] = useState({ ignored_new: 0 });
  const [numberId, setNumberId] = useState(''); // with several numbers: show the chats of one
  const load = useCallback(() => {
    api('/conversations/counts').then(setCounts).catch(() => {});
    return api(`/conversations?view=${view}${search ? `&q=${encodeURIComponent(search)}` : ''}${numberId ? `&number_id=${numberId}` : ''}`).then(setConvs).catch((e) => setError(e.message));
  }, [search, view, numberId]);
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
  const numbers = status?.numbers || [];
  const nameOf = Object.fromEntries(numbers.map((x) => [x.id, x.label || x.display_phone]));
  const several = numbers.length > 1;
  return (
    <div className={`inbox ${active ? 'has-active' : ''}`}>
      <aside className="conv-list card">
        <div className="conv-tools">
          <input placeholder={t('wa.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button onClick={() => setStarting(true)}>{t('wa.new')}</button>
        </div>
        <div className="conv-views" role="tablist" aria-label={t('nav.inbox')}>
          {['all', 'nodeal', 'ignored'].map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{t(`wa.view.${v}`)}{v === 'ignored' && counts.ignored_new > 0 && <span className="unread" title={t('wa.ignoredNew')}>{counts.ignored_new}</span>}</button>)}
        </div>
        {several && (
          <select className="filter conv-filter-number" value={numberId} onChange={(e) => setNumberId(e.target.value)} aria-label={t('wa.number')}>
            <option value="">{t('wa.allNumbers')}</option>
            {numbers.map((x) => <option key={x.id} value={x.id}>{x.label ? `${x.label} · ${x.display_phone}` : x.display_phone}</option>)}
          </select>
        )}
        {error && <div className="error">{error}</div>}
        {convs.length === 0 && <p className="muted pad">{view === 'all' && !search ? t('wa.empty') : t('wa.emptyView')}</p>}
        {convs.map((c) => (
          <button key={c.id} className={`conv ${c.id === activeId ? 'active' : ''}`} onClick={() => setActiveId(c.id)}>
            <span className="avatar">{initials(c.contact_name)}</span>
            <span className="conv-main">
              <span className="conv-top"><strong>{c.contact_name}</strong>{!c.has_deal && !c.ignored && c.last_closed ? <span className={`chip returning ${c.last_closed}`}>{t('wa.returningTag')}</span> : c.live && !c.has_deal && !c.ignored && <span className="chip no-deal">{t('wa.noDeal')}</span>}<small className="muted">{relTime(c.last_message_at)}</small></span>
              <span className="conv-bottom"><span className="conv-preview">{c.last_preview}</span>{c.unread > 0 && c.id !== activeId && <span className="unread">{c.unread}</span>}</span>
              {several && nameOf[c.number_id] && <span className="conv-number">{nameOf[c.number_id]}</span>}
            </span>
          </button>
        ))}
      </aside>
      {active
        ? <div className="thread-col"><button className="link back" onClick={() => setActiveId(null)}>‹ {t('nav.inbox')}</button><Thread key={active.id} conv={active} users={users} can={can} onChanged={load} several={several} onDeleted={() => { setActiveId(null); load(); }} /></div>
        : <div className="card empty-state thread-col"><p className="muted">{t('wa.pick')}</p></div>}
      {starting && <StartModal onClose={() => setStarting(false)} onStarted={async (id) => { setStarting(false); await load(); setActiveId(id); }} />}
    </div>
  );
}
