import { useEffect, useRef, useState } from 'react';
import { Thread } from './InboxPage.jsx';
import { startChat as startWaChat } from '../lib/wa.js';
import { api } from '../lib/api.js';
import { t, dateTime, SOURCES, sourceLabel, money2 } from '../lib/i18n.js';
import TaskModal from './TaskModal.jsx';
import CustomFields from './CustomFields.jsx';
import QuoteModal from './QuoteModal.jsx';
import { LOST_REASONS } from './LostDialog.jsx';
import { SendMaterials, SentList } from './LibraryPage.jsx';
import DealAccount from './DealAccount.jsx';

const ACTIVITY_TYPES = ['note', 'call', 'meeting', 'email', 'whatsapp'];
const SYSTEM_TYPES = ['created', 'stage_change', 'owner_change', 'quote_created', 'quote_accepted', 'quote_approval', 'material_sent', 'material_opened', 'contract_approval', 'contract_stage'];

export default function LeadModal({ lead, pipelines, pipelineId, users, user, can, openChat, onClose, onSaved }) {
  const isNew = !lead.id;
  // An existing deal stays in its pipeline; a new one can pick a pipeline when there are several.
  const [pipeId, setPipeId] = useState(lead.pipeline_id || pipelineId || pipelines.find((p) => p.is_default)?.id || pipelines[0]?.id);
  const stages = pipelines.find((p) => p.id === pipeId)?.stages || [];
  const [fields, setFields] = useState([]);
  const [custom, setCustom] = useState(lead.custom || {});
  const [form, setForm] = useState({
    name: lead.name || '', phone: lead.phone || '', email: lead.email || '', company: lead.company || '',
    value: lead.value || 0, stage_id: lead.stage_id || stages[0]?.id, owner_id: lead.id ? (lead.owner_id || '') : user.id,
    source: lead.source || 'manual', expected_close: lead.expected_close || '', lost_reason: lead.lost_reason || '', lost_reason_code: lead.lost_reason_code || '',
    title: lead.title && lead.title !== lead.name ? lead.title : '',
  });
  const [siblings, setSiblings] = useState([]);
  const fixedContact = isNew && lead.contact_id; // "new deal" started from a contact
  const [activities, setActivities] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [entry, setEntry] = useState({ type: 'note', body: '' });
  const [taskEditing, setTaskEditing] = useState(null);
  const [quotes, setQuotes] = useState([]);
  const [quoteEditing, setQuoteEditing] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [sendingMat, setSendingMat] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const editable = isNew ? can('leads.create') : can('leads.edit');
  const isLost = stages.find((s) => s.id === form.stage_id)?.kind === 'lost';
  const sources = SOURCES.includes(form.source) ? SOURCES : [...SOURCES, form.source];

  const loadSide = () => Promise.all([
    api(`/leads/${lead.id}/activities`).then(setActivities),
    api(`/tasks?lead_id=${lead.id}`).then(setTasks),
    api(`/quotes?lead_id=${lead.id}`).then(setQuotes),
    api(`/leads/${lead.id}/materials`).then((r) => setMaterials(r.sent)),
    lead.contact_deals > 1
      ? api(`/leads?contact_id=${lead.contact_id}`).then((all) => setSiblings(all.filter((l) => l.id !== lead.id)))
      : Promise.resolve(),
  ]).catch((err) => setError(err.message));
  useEffect(() => { if (!isNew) loadSide(); api('/custom-fields').then((all) => setFields(all.filter((f) => f.entity === 'lead'))).catch(() => {}); }, []);

  const save = async (e) => {
    e.preventDefault();
    const body = { ...form, custom, value: Number(form.value) || 0, expected_close: form.expected_close || null, lost_reason: isLost ? (form.lost_reason || null) : null, lost_reason_code: isLost ? (form.lost_reason_code || null) : null };
    if (can('leads.assign')) body.owner_id = form.owner_id || null; else delete body.owner_id;
    if (fixedContact) { body.contact_id = lead.contact_id; for (const k of ['name', 'phone', 'email', 'company']) delete body[k]; }
    if (!isNew && !body.title) body.title = form.name;
    try {
      const res = await api(isNew ? '/leads' : `/leads/${lead.id}`, { method: isNew ? 'POST' : 'PATCH', body });
      if (isNew && res.contact_reused && !fixedContact) window.alert(t('lead.reused'));
      onSaved();
    } catch (err) { setError(err.message); }
  };

  // A lost deal goes back to the first open stage with its whole history; the reason is cleared.
  const reopen = async () => {
    const firstOpen = stages.find((s) => s.kind === 'open');
    if (!firstOpen) return;
    try { await api(`/leads/${lead.id}`, { method: 'PATCH', body: { stage_id: firstOpen.id } }); onSaved(); } catch (err) { setError(err.message); }
  };

  const remove = async () => {
    if (!window.confirm(t('lead.deleteConfirm'))) return;
    try { await api(`/leads/${lead.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };

  const addActivity = async (e) => {
    e.preventDefault();
    if (!entry.body.trim()) return;
    try { await api(`/leads/${lead.id}/activities`, { method: 'POST', body: entry }); setEntry({ ...entry, body: '' }); loadSide(); }
    catch (err) { setError(err.message); }
  };
  // The contact's WhatsApp conversation, shown in the card's "WhatsApp" tab.
  const [chat, setChat] = useState(null);
  const [view, setView] = useState('follow'); // which tab of the card's side is open
  const [accCounts, setAccCounts] = useState({ contracts: 0, contracts_pending: 0, files: 0 });
  const loadChat = () => (lead?.contact_id ? api(`/conversations/by-contact/${lead.contact_id}`).then((r) => { setChat(r); return r; }).catch(() => setChat({ connected: false, conversation: null })) : Promise.resolve(null));
  // also for a contact with no number: someone who writes on WhatsApp with their number hidden still has a chat
  useEffect(() => { if (!isNew) loadChat().then((r) => { if (r?.conversation && (lead.source === 'whatsapp' || r.conversation.unread > 0)) setView('chat'); }); }, [lead?.id]);
  const startChat = () => startWaChat(lead.contact_id).then((id) => id && loadChat()).catch((err) => setError(err.message)); // with several numbers it asks which one first

  const toggleTask = (task) => api(`/tasks/${task.id}`, { method: 'PATCH', body: { done: !task.done_at } }).then(loadSide).catch((err) => setError(err.message));

  // An existing deal opens as a panel from the side, the screen behind it still in view. A click outside it or Esc
  // closes it - unless something typed in the form is not saved yet: then it stays and says so.
  const first = useRef(JSON.stringify([form, custom]));
  const dirty = editable && JSON.stringify([form, custom]) !== first.current;
  const root = useRef(null);
  const [unsaved, setUnsaved] = useState(false);
  const inner = sendingMat || quoteEditing || taskEditing; // a window opened from the card takes Esc and clicks first
  const leave = () => { if (dirty) setUnsaved(true); else onClose(); };
  useEffect(() => {
    if (isNew) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !inner && root.current && !root.current.querySelector('.overlay')) leave(); }; // only the window on top answers Esc
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });
  const stageNow = stages.find((s) => s.id === lead.stage_id);

  return (
    <div className={isNew ? 'overlay' : 'overlay drawer-back'} ref={root} onMouseDown={(e) => { if (!isNew && e.target === e.currentTarget) leave(); }}>
      <div className={`card modal ${isNew ? '' : 'large lead-drawer'}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className={isNew ? 'modal-x' : 'modal-x phone-only'} onClick={onClose} aria-label={t('common.close')}>✕</button>
        {!isNew && (
          <header className="drawer-head">
            <h2>{lead.name}</h2>
            {stageNow && <span className={`badge stage-${stageNow.kind}`}>{stageNow.name}</span>}
            {lead.phone && <span className="muted num" dir="ltr">{lead.phone}</span>}
            <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
          </header>
        )}
        <div className={isNew ? '' : 'lead-layout'}>
          <form onSubmit={save}>
            <h2 className={isNew ? '' : 'phone-only'}>{isNew ? t('lead.new') : lead.name}</h2>
            <fieldset disabled={!editable}>
              <div className="form-section">{t('lead.contact')}</div>
              <label>{t('lead.name')}<input value={form.name} onChange={set('name')} required disabled={Boolean(fixedContact)} /></label>
              {!fixedContact && (
                <>
                  <div className="row">
                    <label>{t('lead.phone')}<input dir="ltr" value={form.phone} onChange={set('phone')} /></label>
                    <label>{t('lead.email')}<input dir="ltr" value={form.email} onChange={set('email')} /></label>
                  </div>
                  <label>{t('lead.company')}<input value={form.company} onChange={set('company')} /></label>
                </>
              )}
              <div className="form-section">{t('lead.deal')}</div>
              <div className="row">
                <label>{t('lead.title')}<input value={form.title} onChange={set('title')} /></label>
                <label>{t('lead.value')}<input type="number" min="0" dir="ltr" value={form.value} onChange={set('value')} /></label>
              </div>
              {isNew && pipelines.length > 1 && (
                <label>{t('lead.pipeline')}
                  <select value={pipeId} onChange={(e) => { setPipeId(e.target.value); setForm({ ...form, stage_id: pipelines.find((p) => p.id === e.target.value)?.stages[0]?.id }); }}>
                    {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              <div className="row">
                <label>{t('lead.stage')}
                  <select value={form.stage_id} onChange={set('stage_id')}>
                    {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                {can('leads.assign') && (
                  <label>{t('lead.owner')}
                    <select value={form.owner_id} onChange={set('owner_id')}>
                      <option value="">{t('pipe.unassigned')}</option>
                      {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="row">
                <label>{t('lead.source')}
                  <select value={form.source} onChange={set('source')}>{sources.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}</select>
                </label>
                <label>{t('lead.expectedClose')}<input type="date" dir="ltr" value={form.expected_close} onChange={set('expected_close')} /></label>
              </div>
              {(lead.source_detail || lead.source_url) && (
                <p className="rv-source">{t('rv.from')}: {lead.source_detail}{' '}
                  {lead.source_url && <a href={lead.source_url} target="_blank" rel="noreferrer noopener">{t('rv.open')}</a>}</p>
              )}
              {isLost && (
                <div className="row">
                  <label>{t('lead.lostReason')}
                    <select value={form.lost_reason_code} onChange={set('lost_reason_code')} required>
                      <option value="">{t('lost.pick')}</option>
                      {LOST_REASONS.map((r) => <option key={r} value={r}>{t(`lost.r.${r}`)}</option>)}
                    </select>
                  </label>
                  <label>{t('lost.note')}<input value={form.lost_reason} onChange={set('lost_reason')} maxLength={300} /></label>
                </div>
              )}
              <CustomFields fields={fields} values={custom} onChange={setCustom} />
            </fieldset>
            {!isNew && lead.stage_kind === 'lost' && (
              <p className="closed-note lost">{t('lost.closed')}{lead.closed_at ? ` · ${dateTime(lead.closed_at)}` : ''}
                {editable && <button type="button" onClick={reopen}>{t('lost.reopen')}</button>}</p>
            )}
            {!isNew && lead.stage_kind === 'won' && <p className="closed-note won">{t('cust.wonNote')}{lead.closed_at ? ` · ${dateTime(lead.closed_at)}` : ''}</p>}
            {error && <div className="error">{error}</div>}
            <div className="actions">
              {unsaved && dirty && <div className="unsaved-note" role="alert">{t('lead.unsaved')}</div>}
              {editable && <button className="primary">{t('common.save')}</button>}
              <button type="button" className={isNew ? '' : unsaved && dirty ? 'drawer-close show' : 'drawer-close'} onClick={onClose}>{unsaved && dirty ? t('lead.discard') : t('common.close')}</button>
              {!isNew && lead.phone && openChat && <button type="button" className="wa-button" onClick={() => openChat(lead.contact_id).catch((err) => setError(err.message))}>{t('wa.openChat')}</button>}
              <div className="spacer" />
              {!isNew && can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
            </div>
          </form>

          {!isNew && (
            <div className="lead-side">
              {siblings.length > 0 && (
                <div className="siblings">
                  {t('lead.otherDeals')} {siblings.map((d) => <span key={d.id} className={`badge stage-${d.stage_kind}`}>{d.title} · {d.stage_name}</span>)}
                </div>
              )}
              {/* The card's side in tabs, like a customer's: one thing at a time, with a count on each tab. */}
              <div className="seg lead-tabs side-tabs" role="tablist">
                {[
                  ['follow', t('lead.tab.follow'), tasks.filter((x) => !x.done_at).length, tasks.some((x) => !x.done_at && new Date(x.due_at) < Date.now())],
                  (lead.phone || chat?.conversation) && ['chat', t('lead.chat'), chat?.conversation?.unread || 0, (chat?.conversation?.unread || 0) > 0],
                  ['quotes', t('lead.tab.quotes'), quotes.length, quotes.some((x) => x.approval === 'pending')],
                  ['contracts', t('da.contracts'), accCounts.contracts, accCounts.contracts_pending > 0],
                  ['files', t('cust.tab.files'), accCounts.files, false],
                  ['materials', t('lead.tab.materials'), materials.length, false],
                ].filter(Boolean).map(([k, label, n, alert]) => (
                  <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'active' : ''} onClick={() => setView(k)}>
                    {label}{n > 0 && <span className={alert ? 'tab-n alert' : 'tab-n'}>{n}</span>}
                  </button>
                ))}
              </div>

              {view === 'follow' && (
                <>
              <div className="side-head">
                <h3>{t('lead.tasks')}</h3>
                <button type="button" onClick={() => setTaskEditing({})}>{t('task.add')}</button>
              </div>
              {tasks.length === 0 && <p className="muted">{t('task.none')}</p>}
              {tasks.map((task) => (
                <div key={task.id} className={`task-line ${task.done_at ? 'done' : new Date(task.due_at) < Date.now() ? 'late' : ''}`}>
                  <input type="checkbox" checked={Boolean(task.done_at)} onChange={() => toggleTask(task)} aria-label={t('task.done')} />
                  <button type="button" className="task-main" onClick={() => setTaskEditing(task)}>
                    <span>{t(`task.type.${task.type}`)} · {task.title}</span>
                    <span className="muted">{dateTime(task.due_at)} · {task.assignee_name}</span>
                  </button>
                </div>
              ))}

                  <div className="side-head spaced-top"><h3>{t('lead.activity')}</h3></div>
                <form className="row" onSubmit={addActivity}>
                  <select className="narrow" value={entry.type} onChange={(e) => setEntry({ ...entry, type: e.target.value })}>
                    {ACTIVITY_TYPES.map((k) => <option key={k} value={k}>{t(`act.${k}`)}</option>)}
                  </select>
                  <input placeholder={t('lead.notePlaceholder')} value={entry.body} onChange={(e) => setEntry({ ...entry, body: e.target.value })} />
                  <button>{t('common.add')}</button>
                </form>
                <div className="timeline">
                  {activities.map((a) => (
                    <div key={a.id} className={`note ${SYSTEM_TYPES.includes(a.type) ? 'system' : ''}`}>
                      <div><span className="tag">{t(`act.${a.type}`)}</span> {a.body}</div>
                      <div className="muted">{a.user_name} · {dateTime(a.created_at)}</div>
                    </div>
                  ))}
                </div>
                </>
              )}
              {view === 'chat' && (
                <div className="lead-chat">
                  {!chat ? <p className="muted">{t('app.loading')}</p>
                    : chat.conversation ? <Thread conv={chat.conversation} users={users} can={can} onChanged={loadChat} embedded />
                    : !chat.connected ? <p className="muted">{t('lead.chatNoConn')}</p>
                    : (
                      <div className="lead-chat-empty">
                        <p className="muted">{t('lead.chatNone')}</p>
                        {editable && <button type="button" className="wa-button" onClick={startChat}>{t('lead.chatStart')}</button>}
                      </div>
                    )}
                </div>
              )}
              {view === 'quotes' && (
                <>
              <div className="side-head">
                <h3>{t('q.quotes')}</h3>
                {can('leads.edit') && <button type="button" onClick={() => setQuoteEditing({ lead_id: lead.id })}>{t('q.new')}</button>}
              </div>
              {quotes.map((qt) => (
                <button key={qt.id} type="button" className="deal-line" onClick={() => setQuoteEditing(qt)}>
                  <span><strong dir="ltr">{qt.ref || `#${qt.seq}`}</strong><small className="muted" dir="ltr">{qt.issue_date}</small></span>
                  <span className="deal-line-end"><b>{money2(qt.total)} {qt.currency}</b><span className={`badge q-${qt.status}`}>{t(`q.status.${qt.status}`)}</span></span>
                </button>
              ))}

                  {quotes.length === 0 && <p className="muted">{t('lead.noQuotes')}</p>}
                </>
              )}
              {view === 'materials' && (
                <>
              <div className="side-head">
                <h3>{t('lib.materials')}</h3>
                {can('leads.edit') && <button type="button" onClick={() => setSendingMat(true)}>{t('lib.send')}</button>}
              </div>
              {materials.length === 0 ? <p className="muted">{t('lib.noneSent')}</p> : <SentList sent={materials} compact />}

                </>
              )}
              {/* Documents and contracts sit on the account behind the deal, from the first stage on. Kept mounted so the tab counts are known before either is opened. */}
              <div hidden={view !== 'contracts' && view !== 'files'}>
                <DealAccount lead={lead} can={can} onWon={onSaved} show={view === 'files' ? 'files' : 'contracts'} onCounts={(a) => setAccCounts((cur) => ({ ...cur, ...a }))} />
              </div>
            </div>
          )}
        </div>
      </div>
      {sendingMat && <SendMaterials leadId={lead.id} onClose={() => { setSendingMat(false); loadSide(); }} />}
      {quoteEditing && (
        <div onClick={(e) => e.stopPropagation()}>
          <QuoteModal quote={quoteEditing} can={can} onClose={() => setQuoteEditing(null)} onSaved={() => { setQuoteEditing(null); loadSide(); }} />
        </div>
      )}
      {taskEditing && (
        <div onClick={(e) => e.stopPropagation()}>
          <TaskModal task={taskEditing.id ? taskEditing : null} lead={lead} users={users} user={user} can={can}
            onClose={() => setTaskEditing(null)} onSaved={() => { setTaskEditing(null); loadSide(); }} />
        </div>
      )}
    </div>
  );
}
