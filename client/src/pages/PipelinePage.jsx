import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, dateTime, sourceLabel, initials } from '../lib/i18n.js';
import Icon from '../lib/icons.jsx';
import LeadModal from './LeadModal.jsx';
import StagesModal from './StagesModal.jsx';
import LostDialog from './LostDialog.jsx';

// Open stages walk through a graded palette; won and lost keep fixed colours.
const STAGE_HUES = ['#56708F', '#3D7F96', '#2B8C8C', '#3A9477', '#6B9645', '#A08A2C', '#B0722E'];
const stageColor = (stage, openIndex) => (stage.kind === 'won' ? '#1E7A46' : stage.kind === 'lost' ? '#B3372B' : STAGE_HUES[openIndex % STAGE_HUES.length]);
const daysIn = (v) => Math.max(0, Math.floor((Date.now() - new Date(v).getTime()) / 86400000));

export default function PipelinePage({ user, can, openChat, goTo, initial, onFilter }) {
  const [pipelines, setPipelines] = useState([]);
  const [pipelineId, setPipelineId] = useState(null);
  const [leads, setLeads] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState(initial?.q || ''); // the list view hands over what was being searched
  const [owner, setOwner] = useState(initial?.owner_id || '');
  useEffect(() => { onFilter?.({ q: search, owner_id: owner }); }, [search, owner, onFilter]);
  const [editing, setEditing] = useState(null); // lead object, or { stage_id } for a new one
  const [managing, setManaging] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [overStage, setOverStage] = useState(null);
  const [error, setError] = useState('');
  const [losing, setLosing] = useState(null); // the deal dropped on "lost", waiting for its reason

  const load = useCallback(async () => {
    try {
      const pls = await api('/pipelines');
      const pid = pls.some((x) => x.id === pipelineId) ? pipelineId : pls[0]?.id;
      const p = new URLSearchParams({ pipeline_id: pid });
      if (search) p.set('q', search);
      if (owner) p.set('owner_id', owner);
      const [l, u] = await Promise.all([api(`/leads?${p}`), api('/users')]);
      setPipelines(pls); if (pid !== pipelineId) setPipelineId(pid); setLeads(l); setUsers(u); setError('');
    } catch (err) { setError(err.message); }
  }, [search, owner, pipelineId]);
  const pipeline = pipelines.find((x) => x.id === pipelineId) || pipelines[0];
  const stages = pipeline?.stages || [];
  useEffect(() => { const timer = setTimeout(load, search ? 300 : 0); return () => clearTimeout(timer); }, [load, search]);

  const send = async (lead, stageId, extra) => {
    setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, stage_id: stageId, stage_changed_at: new Date().toISOString() } : l)));
    try { await api(`/leads/${lead.id}`, { method: 'PATCH', body: { stage_id: stageId, ...extra } }); }
    catch (err) { setError(err.message); load(); }
  };
  const moveTo = (stageId) => {
    const lead = leads.find((l) => l.id === dragId);
    setDragId(null); setOverStage(null);
    if (!lead || lead.stage_id === stageId) return;
    // Losing a deal asks why first; everything else moves at once.
    if (stages.find((x) => x.id === stageId)?.kind === 'lost') setLosing({ lead, stageId }); else send(lead, stageId);
  };

  // The board is exactly as tall as the room left on the screen: each stage scrolls its own cards, and the sideways
  // scrollbar stays at the bottom of the screen instead of under the longest stage. (Phones keep the flowing page.)
  const board = useRef(null);
  const fit = useCallback(() => {
    const el = board.current;
    if (el) el.style.setProperty('--board-h', `${Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - 10))}px`);
  }, []);
  useLayoutEffect(fit); // after every render: the toolbar may have wrapped, a notice may have appeared
  useEffect(() => {
    window.addEventListener('resize', fit);
    const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (seen && board.current?.parentElement) seen.observe(board.current.parentElement);
    return () => { window.removeEventListener('resize', fit); seen?.disconnect(); };
  }, [fit]);
  // Dragging any empty part of the board moves it sideways. A card, a button or a mostly up-and-down movement
  // (a stage's own scrollbar) is left alone.
  const pan = (e) => {
    if (e.button !== 0 || e.target.closest('.deal, button, a, input, select')) return;
    const el = board.current; const x0 = e.clientX; const y0 = e.clientY; let last = x0; let on = false;
    const move = (m) => {
      if (!on) {
        const dx = Math.abs(m.clientX - x0);
        if (dx < 6 || dx < Math.abs(m.clientY - y0)) return;
        on = true; el.classList.add('panning');
      }
      el.scrollLeft -= m.clientX - last; last = m.clientX; m.preventDefault();
    };
    const up = () => { el.classList.remove('panning'); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };

  const kindOf = Object.fromEntries(stages.map((s) => [s.id, s.kind]));
  const sum = (list) => list.reduce((n, l) => n + Number(l.value), 0);
  const open = leads.filter((l) => kindOf[l.stage_id] === 'open');
  const won = leads.filter((l) => kindOf[l.stage_id] === 'won');
  const lost = leads.filter((l) => kindOf[l.stage_id] === 'lost');
  const noStep = open.filter((l) => !l.next_task_at).length;
  const now = Date.now();
  let openIndex = -1;

  return (
    <>
      <div className="toolbar">
        {pipelines.length > 1 && (
          <select className="filter pipeline-pick" value={pipeline?.id || ''} onChange={(e) => setPipelineId(e.target.value)} aria-label={t('lead.pipeline')}>
            {pipelines.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
        <input className="search" placeholder={t('pipe.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {user.scope !== 'own' && (
          <select className="filter" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">{t('pipe.allOwners')}</option>
            {users.filter((u) => u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        <div className="pipe-stats">
          <span><b>{open.length}</b> {t('pipe.openDeals')}</span>
          <span><b>{money(sum(open))}</b> {t('pipe.openValue')}</span>
          <button type="button" className="good" onClick={() => goTo?.('customers')} title={t('pipe.see.won')}><b>{won.length}</b> {t('leads.st.won')} · <b>{money(sum(won))}</b></button>
          <button type="button" className="bad" onClick={() => goTo?.('leads', { status: 'lost' })} title={t('pipe.see.lost')}><b>{lost.length}</b> {t('leads.st.lost')}</button>
          {noStep > 0 && <span className="warn"><b>{noStep}</b> {t('pipe.noNextStep')}</span>}
        </div>
        <div className="spacer" />
        {can('pipeline.manage') && <button onClick={() => setManaging(true)}>{t('pipe.manageStages')}</button>}
        {can('leads.create') && <button className="primary" onClick={() => setEditing({})}>{t('pipe.addLead')}</button>}
      </div>
      {error && <div className="error">{error}</div>}

      <div className="board fit" ref={board} onMouseDown={pan}>
        {stages.filter((x) => x.kind === 'open').map((stage) => {
          openIndex += 1;
          const color = stageColor(stage, openIndex);
          const items = leads.filter((l) => l.stage_id === stage.id);
          return (
            <section key={stage.id} className={`column ${overStage === stage.id ? 'over' : ''}`} style={{ '--stage': color }}
              onDragOver={(e) => { if (can('leads.edit') && dragId) { e.preventDefault(); setOverStage(stage.id); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverStage(null); }}
              onDrop={() => moveTo(stage.id)}>
              <header className="stage-head">
                <span className="stage-name">{stage.name}</span>
                <span className="stage-count">{items.length}</span>
              </header>
              <div className="stage-sub">
                <span>{money(sum(items))}</span>
                {can('leads.create') && (
                  <button className="add-here" title={t('pipe.addHere')} aria-label={t('pipe.addHere')} onClick={() => setEditing({ stage_id: stage.id })}>
                    <Icon name="plus" size={15} />
                  </button>
                )}
              </div>
              <div className="cards">
                {items.length === 0 && <div className="empty-col">{t('pipe.emptyColumn')}</div>}
                {items.map((lead) => {
                  const state = stage.kind !== 'open' ? 'closed' : !lead.next_task_at ? 'none' : new Date(lead.next_task_at) < now ? 'late' : 'ok';
                  const sub = [lead.title !== lead.name ? lead.title : null, lead.company].filter(Boolean).join(' · ');
                  return (
                    <article key={lead.id} className={`deal state-${state} ${dragId === lead.id ? 'dragging' : ''}`} draggable={can('leads.edit')}
                      onDragStart={() => setDragId(lead.id)} onDragEnd={() => { setDragId(null); setOverStage(null); }} onClick={() => setEditing(lead)}>
                      <div className="deal-top">
                        <span className="deal-name">{lead.name}</span>
                        {Number(lead.value) > 0 && <span className="deal-value">{money(lead.value)}</span>}
                      </div>
                      {sub && <div className="deal-sub">{sub}</div>}
                      {state !== 'closed' && (
                        <div className="deal-step">
                          <Icon name="clock" size={14} />
                          <span>{state === 'none' ? t('pipe.noNextStep') : `${state === 'late' ? `${t('pipe.late')} · ` : ''}${dateTime(lead.next_task_at)}`}</span>
                        </div>
                      )}
                      <div className="deal-foot">
                        <span className="owner">
                          <span className={`avatar small ${lead.owner_name ? '' : 'empty'}`}>{lead.owner_name ? initials(lead.owner_name) : '–'}</span>
                          {lead.owner_name || t('pipe.unassigned')}
                        </span>
                        <span className="deal-meta">
                          <span className="chip">{sourceLabel(lead.source)}</span>
                          {daysIn(lead.stage_changed_at) > 0 && <span className="age" title={dateTime(lead.stage_changed_at)}>{daysIn(lead.stage_changed_at)} {t('pipe.day')}</span>}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {/* Closed deals leave the board: while a card is being dragged, two targets rise from the bottom of the screen. */}
      <div className={`closers ${dragId ? 'show' : ''}`} aria-hidden={!dragId}>
        {['lost', 'won'].map((kind) => {
          const stage = stages.find((x) => x.kind === kind);
          if (!stage) return null;
          return (
            <div key={kind} className={`closer ${kind} ${overStage === stage.id ? 'over' : ''}`}
              onDragOver={(e) => { if (can('leads.edit') && dragId) { e.preventDefault(); setOverStage(stage.id); } }}
              onDragLeave={() => setOverStage(null)} onDrop={() => moveTo(stage.id)}>
              <strong>{stage.name}</strong><span>{t(`pipe.drop.${kind}`)}</span>
            </div>
          );
        })}
      </div>
      {losing && <LostDialog name={losing.lead.name} onClose={() => setLosing(null)} onConfirm={(why) => { send(losing.lead, losing.stageId, why); setLosing(null); }} />}
      {editing && (
        <LeadModal lead={editing} pipelines={pipelines} pipelineId={pipeline?.id} users={users} user={user} can={can} openChat={openChat}
          onClose={() => { setEditing(null); load(); }} onSaved={() => { setEditing(null); load(); }} />
      )}
      {managing && pipeline && <StagesModal pipeline={pipeline} canDelete={pipelines.length > 1} onClose={() => setManaging(false)} onChanged={load} onSelect={setPipelineId} />}
    </>
  );
}
