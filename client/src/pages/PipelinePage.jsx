import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, dateTime } from '../lib/i18n.js';
import LeadModal from './LeadModal.jsx';
import StagesModal from './StagesModal.jsx';

export default function PipelinePage({ user, can }) {
  const [stages, setStages] = useState([]);
  const [leads, setLeads] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // lead object, or {} for a new one
  const [managing, setManaging] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, l, u] = await Promise.all([
        api('/pipeline'), api('/leads' + (search ? `?q=${encodeURIComponent(search)}` : '')), api('/users'),
      ]);
      setStages(p.stages); setLeads(l); setUsers(u); setError('');
    } catch (err) { setError(err.message); }
  }, [search]);
  useEffect(() => { const timer = setTimeout(load, search ? 300 : 0); return () => clearTimeout(timer); }, [load, search]);

  const moveTo = async (stageId) => {
    const lead = leads.find((l) => l.id === dragId);
    setDragId(null);
    if (!lead || lead.stage_id === stageId) return;
    setLeads(leads.map((l) => (l.id === lead.id ? { ...l, stage_id: stageId } : l)));
    try { await api(`/leads/${lead.id}`, { method: 'PATCH', body: { stage_id: stageId } }); }
    catch (err) { setError(err.message); load(); }
  };

  const now = Date.now();
  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder={t('pipe.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="spacer" />
        {can('pipeline.manage') && <button onClick={() => setManaging(true)}>{t('pipe.manageStages')}</button>}
        {can('leads.create') && <button className="primary" onClick={() => setEditing({})}>{t('pipe.addLead')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="board">
        {stages.map((stage) => {
          const items = leads.filter((l) => l.stage_id === stage.id);
          return (
            <section key={stage.id} className={`column kind-${stage.kind}`}
              onDragOver={(e) => can('leads.edit') && e.preventDefault()} onDrop={() => moveTo(stage.id)}>
              <header>
                <strong>{stage.name}</strong>
                <span className="muted">{items.length} · {money(items.reduce((s, l) => s + Number(l.value), 0))}</span>
              </header>
              {items.map((lead) => (
                <article key={lead.id} className="lead" draggable={can('leads.edit')}
                  onDragStart={() => setDragId(lead.id)} onClick={() => setEditing(lead)}>
                  <div className="lead-name">{lead.name}</div>
                  {lead.company && <div className="muted">{lead.company}</div>}
                  {lead.phone && <div className="muted" dir="ltr">{lead.phone}</div>}
                  {stage.kind === 'open' && (
                    <div className={`next-task ${!lead.next_task_at ? 'none' : new Date(lead.next_task_at) < now ? 'late' : ''}`}>
                      {lead.next_task_at ? dateTime(lead.next_task_at) : t('pipe.noTask')}
                    </div>
                  )}
                  <div className="lead-foot">
                    <span>{lead.owner_name || t('pipe.unassigned')}</span>
                    {Number(lead.value) > 0 && <span>{money(lead.value)}</span>}
                  </div>
                </article>
              ))}
            </section>
          );
        })}
      </div>
      {editing && (
        <LeadModal lead={editing} stages={stages} users={users} user={user} can={can}
          onClose={() => { setEditing(null); load(); }} onSaved={() => { setEditing(null); load(); }} />
      )}
      {managing && <StagesModal stages={stages} onClose={() => setManaging(false)} onChanged={load} />}
    </>
  );
}
