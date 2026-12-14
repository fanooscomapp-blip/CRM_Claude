import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, toLocalInput, fromLocalInput } from '../lib/i18n.js';

export const TASK_TYPES = ['task', 'call', 'meeting', 'follow_up'];
const defaultDue = () => { const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); return toLocalInput(d); };

// Create / edit a task or meeting. `lead` (optional) pins it to a lead; `leads` (optional) offers a picker.
export default function TaskModal({ task, lead, leads, users, user, can, initialDue, onClose, onSaved }) {
  const isNew = !task?.id;
  const [form, setForm] = useState({
    title: task?.title || '', type: task?.type || 'task', due: task?.due_at ? toLocalInput(task.due_at) : (initialDue || defaultDue()),
    duration_min: task?.duration_min || '', notes: task?.notes || '', assigned_to: task?.assigned_to || user.id,
    lead_id: task?.lead_id || lead?.id || '', remind_minutes: task?.remind_minutes ?? 15,
  });
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    const body = {
      title: form.title, type: form.type, due_at: fromLocalInput(form.due), notes: form.notes || null,
      duration_min: form.duration_min ? Number(form.duration_min) : null, lead_id: form.lead_id || null, remind_minutes: Number(form.remind_minutes),
    };
    if (can('leads.assign')) body.assigned_to = form.assigned_to;
    try { await api(isNew ? '/tasks' : `/tasks/${task.id}`, { method: isNew ? 'POST' : 'PATCH', body }); onSaved(); }
    catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('task.deleteConfirm'))) return;
    try { await api(`/tasks/${task.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay top">
      <form className="card modal small" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{isNew ? t('task.new') : t('task.edit')}</h2>
        <label>{t('task.title')}<input value={form.title} onChange={set('title')} required autoFocus /></label>
        <div className="row">
          <label>{t('task.type')}
            <select value={form.type} onChange={set('type')}>{TASK_TYPES.map((k) => <option key={k} value={k}>{t(`task.type.${k}`)}</option>)}</select>
          </label>
          <label>{t('task.duration')}<input type="number" min="1" dir="ltr" value={form.duration_min} onChange={set('duration_min')} /></label>
        </div>
        <div className="row">
          <label>{t('task.due')}<input type="datetime-local" dir="ltr" value={form.due} onChange={set('due')} required /></label>
          <label>{t('task.remind')}
            <select value={form.remind_minutes} onChange={set('remind_minutes')}>
              {[0, 5, 15, 30, 60, 120, 1440].map((m) => <option key={m} value={m}>{t(`task.remind.${m}`)}</option>)}
            </select>
          </label>
        </div>
        {can('leads.assign') && (
          <label>{t('task.assignee')}
            <select value={form.assigned_to} onChange={set('assigned_to')}>
              {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
        {lead ? <p className="muted">{t('task.lead')}: {lead.name}</p> : leads && (
          <label>{t('task.lead')}
            <select value={form.lead_id} onChange={set('lead_id')}>
              <option value="">{t('task.noLead')}</option>
              {leads.map((l) => <option key={l.id} value={l.id}>{l.name}{l.company ? ` · ${l.company}` : ''}</option>)}
            </select>
          </label>
        )}
        <label>{t('task.notes')}<input value={form.notes} onChange={set('notes')} /></label>
        {error && <div className="error">{error}</div>}
        <div className="actions">
          <button className="primary">{t('common.save')}</button>
          <button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />
          {!isNew && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
    </div>
  );
}
