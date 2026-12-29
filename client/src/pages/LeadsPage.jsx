import { useCallback, useEffect, useState } from 'react';
import { api, download } from '../lib/api.js';
import { t, money, dateOnly, dateTime, SOURCES, sourceLabel, getLang } from '../lib/i18n.js';
import LeadModal from './LeadModal.jsx';
import ImportModal from './ImportModal.jsx';
import { LOST_REASONS } from './LostDialog.jsx';
import { tzOffset, dayText } from '../lib/period.js';

export default function LeadsPage({ user, can, openChat, initial, onFilter }) {
  const [pipelines, setPipelines] = useState([]);
  const [users, setUsers] = useState([]);
  const [leads, setLeads] = useState([]);
  const [filters, setFilters] = useState({ q: '', stage_id: '', owner_id: '', source: '', status: '', lost_reason_code: '', ...(initial || {}) }); // the dashboard opens this page already filtered
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  useEffect(() => { onFilter?.({ q: filters.q, owner_id: filters.owner_id }); }, [filters.q, filters.owner_id, onFilter]); // carried over when the view is switched

  // A period comes from the dashboard: deals added in it, or deals closed in it. It shows as a chip that can be removed.
  const period = filters.closed_from || filters.closed_to ? 'closed' : filters.created_from || filters.created_to ? 'created' : null;
  const noPeriod = { created_from: '', created_to: '', closed_from: '', closed_to: '' };
  const query = new URLSearchParams([...Object.entries(filters).filter(([, v]) => v), ...(period ? [['tz', tzOffset()]] : [])]).toString();
  const load = useCallback(async () => {
    try {
      const [p, u, l] = await Promise.all([api('/pipelines'), api('/users'), api('/leads' + (query ? `?${query}` : ''))]);
      setPipelines(p); setUsers(u); setLeads(l); setError('');
    } catch (err) { setError(err.message); }
  }, [query]);
  useEffect(() => { const timer = setTimeout(load, 250); return () => clearTimeout(timer); }, [load]);

  return (
    <>
      <div className="toolbar">
        <div className="seg" role="tablist">
          {['', 'open', 'won', 'lost'].map((k) => (
            <button key={k} type="button" role="tab" aria-selected={filters.status === k} className={filters.status === k ? 'active' : ''}
              onClick={() => setFilters({ ...filters, status: k, stage_id: '', lost_reason_code: '', ...(period === 'closed' ? noPeriod : {}) })}>{t(`leads.st.${k || 'all'}`)}</button>
          ))}
        </div>
        <input className="search" placeholder={t('pipe.search')} value={filters.q} onChange={set('q')} />
        <select className="filter" value={filters.stage_id} onChange={set('stage_id')}>
          <option value="">{t('leads.allStages')}</option>
          {pipelines.flatMap((p) => p.stages.filter((s) => !filters.status || s.kind === filters.status).map((s) => <option key={s.id} value={s.id}>{pipelines.length > 1 ? `${p.name} · ` : ''}{s.name}</option>))}
        </select>
        {user.scope !== 'own' && (
          <select className="filter" value={filters.owner_id} onChange={set('owner_id')}>
            <option value="">{t('leads.allOwners')}</option>
            {user.scope === 'all' && <option value="none">{t('pipe.unassigned')}</option>}
            {users.filter((u) => u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        {filters.status === 'lost' && (
          <select className="filter" value={filters.lost_reason_code} onChange={set('lost_reason_code')}>
            <option value="">{t('lost.allReasons')}</option>
            {LOST_REASONS.map((r) => <option key={r} value={r}>{t(`lost.r.${r}`)}</option>)}
          </select>
        )}
        <select className="filter" value={filters.source} onChange={set('source')}>
          <option value="">{t('leads.allSources')}</option>
          {SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
        </select>
        {period && (
          <span className="period-chip">
            {t(period === 'closed' ? 'per.closed' : 'per.added')}: <bdi dir="ltr">{dayText(filters[`${period}_from`], getLang()) || '…'} – {dayText(filters[`${period}_to`], getLang()) || '…'}</bdi>
            <button type="button" aria-label={t('per.clear')} title={t('per.clear')} onClick={() => setFilters({ ...filters, ...noPeriod })}>✕</button>
          </span>
        )}
        <div className="spacer" />
        <span className="muted">{leads.length} {t('leads.count')}</span>
        <button onClick={() => download('/leads/export.csv' + (query ? `?${query}` : ''), 'leads.csv').catch((e) => setError(e.message))}>{t('leads.export')}</button>
        {can('leads.create') && <button onClick={() => setImporting(true)}>{t('imp.button')}</button>}
        {can('leads.create') && <button className="primary" onClick={() => setEditing({})}>{t('pipe.addLead')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card table-wrap flush">
        <table className="hover">
          <thead><tr>
            <th>{t('lead.name')}</th><th>{t('lead.phone')}</th><th>{t('lead.company')}</th><th>{t('lead.stage')}</th>
            <th>{t('lead.owner')}</th><th>{t('lead.source')}</th><th>{t('lead.value')}</th><th>{filters.status === 'lost' ? t('lead.lostReason') : t('pipe.nextTask')}</th><th>{t('lead.created')}</th>
          </tr></thead>
          <tbody>
            {leads.map((l) => (
              <tr key={l.id} onClick={() => setEditing(l)}>
                <td><strong>{l.name}</strong>{l.title !== l.name && <div className="muted">{l.title}</div>}</td>
                <td dir="ltr" className="num">{l.phone}</td>
                <td>{l.company}</td>
                <td><span className={`badge stage-${l.stage_kind}`}>{l.stage_name}</span></td>
                <td>{l.owner_name || t('pipe.unassigned')}</td>
                <td>{sourceLabel(l.source)}</td>
                <td>{Number(l.value) > 0 ? money(l.value) : ''}</td>
                {filters.status === 'lost'
                  ? <td>{l.lost_reason_code ? t(`lost.r.${l.lost_reason_code}`) : ''}{l.lost_reason && <div className="muted">{l.lost_reason}</div>}</td>
                  : <td className={l.next_task_at && new Date(l.next_task_at) < Date.now() ? 'late-text' : ''}>{l.next_task_at ? dateTime(l.next_task_at) : ''}</td>}
                <td>{dateOnly(l.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {leads.length === 0 && <p className="muted pad">{t('leads.empty')}</p>}
      </div>
      {importing && <ImportModal pipelines={pipelines} users={users} user={user} can={can} onClose={() => setImporting(false)} onDone={load} />}
      {editing && (
        <LeadModal lead={editing} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat}
          onClose={() => { setEditing(null); load(); }} onSaved={() => { setEditing(null); load(); }} />
      )}
    </>
  );
}
