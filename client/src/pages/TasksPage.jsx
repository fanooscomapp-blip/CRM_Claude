import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { getWeekStart } from '../lib/period.js';
import { t, dateTime, timeOnly, dayKey, locale, toLocalInput } from '../lib/i18n.js';
import TaskModal from './TaskModal.jsx';

const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

export default function TasksPage({ user, can }) {
  const [view, setView] = useState('list');
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [who, setWho] = useState(user.id); // user id, or '' for everyone (needs leads.view_all)
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [leads, setLeads] = useState([]);
  const [editing, setEditing] = useState(null); // { task } or { initialDue }
  const [error, setError] = useState('');

  // Calendar loads the visible 6-week grid; the list loads everything open plus recent done.
  const gridStart = new Date(month); gridStart.setDate(1 - ((month.getDay() - getWeekStart() + 7) % 7)); // weeks start on the day the company chose
  const gridEnd = new Date(gridStart); gridEnd.setDate(gridStart.getDate() + 42);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (who) p.set('assigned_to', who);
    if (view === 'calendar') { p.set('from', gridStart.toISOString()); p.set('to', gridEnd.toISOString()); }
    try {
      const [tk, u, l] = await Promise.all([api(`/tasks?${p}`), api('/users'), api('/leads')]);
      setTasks(tk); setUsers(u); setLeads(l); setError('');
    } catch (err) { setError(err.message); }
  }, [view, who, month.getTime()]);
  useEffect(() => { load(); }, [load]);

  const toggle = (task) => api(`/tasks/${task.id}`, { method: 'PATCH', body: { done: !task.done_at } }).then(load).catch((e) => setError(e.message));

  const today = dayKey(new Date());
  const groups = { overdue: [], today: [], upcoming: [], completed: [] };
  for (const task of tasks) {
    if (task.done_at) groups.completed.push(task);
    else if (dayKey(task.due_at) === today) groups.today.push(task);
    else if (new Date(task.due_at) < new Date()) groups.overdue.push(task);
    else groups.upcoming.push(task);
  }
  groups.completed = groups.completed.slice(-20).reverse();

  const Line = ({ task }) => (
    <div className={`task-line ${task.done_at ? 'done' : ''}`}>
      <input type="checkbox" checked={Boolean(task.done_at)} onChange={() => toggle(task)} aria-label={t('task.done')} />
      <button type="button" className="task-main" onClick={() => setEditing({ task })}>
        <span>{t(`task.type.${task.type}`)} · {task.title}{task.lead_name ? ` — ${task.lead_name}` : ''}</span>
        <span className="muted">{dateTime(task.due_at)} · {task.assignee_name}</span>
      </button>
    </div>
  );

  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(gridStart); d.setDate(gridStart.getDate() + i); return d; });
  const byDay = {};
  for (const task of tasks) (byDay[dayKey(task.due_at)] ||= []).push(task);
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>{t('task.list')}</button>
          <button className={view === 'calendar' ? 'active' : ''} onClick={() => setView('calendar')}>{t('task.calendar')}</button>
        </div>
        {user.scope !== 'own' && (
          <select className="filter" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value={user.id}>{t('task.mine')}</option>
            <option value="">{t('task.everyone')}</option>
            {users.filter((u) => u.id !== user.id && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
        {view === 'calendar' && (
          <div className="cal-nav">
            <button onClick={() => shift(-1)} aria-label={t('common.prev')}>‹</button>
            <strong>{month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</strong>
            <button onClick={() => shift(1)} aria-label={t('common.next')}>›</button>
            <button onClick={() => setMonth(startOfMonth(new Date()))}>{t('cal.today')}</button>
          </div>
        )}
        <div className="spacer" />
        <button className="primary" onClick={() => setEditing({})}>{t('task.add')}</button>
      </div>
      {error && <div className="error">{error}</div>}

      {view === 'list' ? (
        <div className="page">
          {tasks.length === 0 && <p className="muted">{t('task.none')}</p>}
          {['overdue', 'today', 'upcoming', 'completed'].map((g) => groups[g].length > 0 && (
            <section key={g} className={`card group-${g}`}>
              <h2>{t(`task.${g}`)} <span className="muted">({groups[g].length})</span></h2>
              {groups[g].map((task) => <Line key={task.id} task={task} />)}
            </section>
          ))}
        </div>
      ) : (
        <div className="card calendar">
          {days.slice(0, 7).map((d) => <div key={d.getDay()} className="cal-head">{d.toLocaleDateString(locale(), { weekday: 'short' })}</div>)}
          {days.map((d) => {
            const key = dayKey(d);
            const due = new Date(d); due.setHours(10, 0, 0, 0);
            return (
              <div key={key} className={`cal-day ${d.getMonth() !== month.getMonth() ? 'other' : ''} ${key === today ? 'today' : ''}`}
                onClick={() => setEditing({ initialDue: toLocalInput(due) })}>
                <div className="cal-num">{d.getDate()}</div>
                {(byDay[key] || []).map((task) => (
                  <button key={task.id} type="button" className={`cal-task type-${task.type} ${task.done_at ? 'done' : ''}`}
                    onClick={(e) => { e.stopPropagation(); setEditing({ task }); }}>
                    <span dir="ltr">{timeOnly(task.due_at)}</span> {task.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <TaskModal task={editing.task} initialDue={editing.initialDue} leads={leads} users={users} user={user} can={can}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </>
  );
}
