import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateTime } from '../lib/i18n.js';

export default function LeadModal({ lead, stages, users, user, can, onClose, onSaved }) {
  const isNew = !lead.id;
  const [form, setForm] = useState({
    name: lead.name || '', phone: lead.phone || '', email: lead.email || '', company: lead.company || '',
    value: lead.value || 0, stage_id: lead.stage_id || stages[0]?.id, owner_id: lead.id ? (lead.owner_id || '') : user.id,
  });
  const [notes, setNotes] = useState([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const editable = isNew ? can('leads.create') : can('leads.edit');

  const loadNotes = () => api(`/leads/${lead.id}/activities`).then(setNotes).catch(() => {});
  useEffect(() => { if (!isNew) loadNotes(); }, []);

  const save = async (e) => {
    e.preventDefault();
    const body = { ...form, value: Number(form.value) || 0 };
    if (can('leads.assign')) body.owner_id = form.owner_id || null; else delete body.owner_id;
    try {
      await api(isNew ? '/leads' : `/leads/${lead.id}`, { method: isNew ? 'POST' : 'PATCH', body });
      onSaved();
    } catch (err) { setError(err.message); }
  };

  const remove = async () => {
    if (!window.confirm(t('lead.deleteConfirm'))) return;
    try { await api(`/leads/${lead.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };

  const addNote = async () => {
    if (!note.trim()) return;
    try { await api(`/leads/${lead.id}/activities`, { method: 'POST', body: { body: note } }); setNote(''); loadNotes(); }
    catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={save}>
          <h2>{isNew ? t('lead.new') : lead.name}</h2>
          <fieldset disabled={!editable}>
            <label>{t('lead.name')}<input value={form.name} onChange={set('name')} required /></label>
            <div className="row">
              <label>{t('lead.phone')}<input dir="ltr" value={form.phone} onChange={set('phone')} /></label>
              <label>{t('lead.email')}<input dir="ltr" value={form.email} onChange={set('email')} /></label>
            </div>
            <div className="row">
              <label>{t('lead.company')}<input value={form.company} onChange={set('company')} /></label>
              <label>{t('lead.value')}<input type="number" min="0" dir="ltr" value={form.value} onChange={set('value')} /></label>
            </div>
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
                    {users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
              )}
            </div>
          </fieldset>
          {error && <div className="error">{error}</div>}
          <div className="actions">
            {editable && <button className="primary">{t('common.save')}</button>}
            <button type="button" onClick={onClose}>{t('common.close')}</button>
            <div className="spacer" />
            {!isNew && can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
          </div>
        </form>
        {!isNew && (
          <div className="notes">
            <h3>{t('lead.notes')}</h3>
            <div className="row">
              <input placeholder={t('lead.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addNote()} />
              <button type="button" onClick={addNote}>{t('common.add')}</button>
            </div>
            {notes.map((n) => (
              <div key={n.id} className="note">
                <div>{n.body}</div>
                <div className="muted">{n.user_name} · {dateTime(n.created_at)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
