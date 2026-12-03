import { useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';

// Rename, change type (open/won/lost), reorder, delete and add pipeline stages.
export default function StagesModal({ stages, onClose, onChanged }) {
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const run = async (fn) => { try { setError(''); await fn(); await onChanged(); } catch (err) { setError(err.message); } };

  const move = (i, dir) => {
    const ids = stages.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    run(() => api('/stages/order', { method: 'PUT', body: { ids } }));
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <h2>{t('pipe.manageStages')}</h2>
        {error && <div className="error">{error}</div>}
        {stages.map((s, i) => (
          <div key={s.id} className="stage-row">
            <input defaultValue={s.name} key={s.name} aria-label={t('lead.stage')}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.name) run(() => api(`/stages/${s.id}`, { method: 'PATCH', body: { name: v } })); }} />
            <select value={s.kind} onChange={(e) => run(() => api(`/stages/${s.id}`, { method: 'PATCH', body: { kind: e.target.value } }))}>
              {['open', 'won', 'lost'].map((k) => <option key={k} value={k}>{t(`stage.kind.${k}`)}</option>)}
            </select>
            <button type="button" title={t('stage.up')} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" title={t('stage.down')} disabled={i === stages.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="danger" title={t('common.delete')}
              onClick={() => window.confirm(t('stage.deleteConfirm')) && run(() => api(`/stages/${s.id}`, { method: 'DELETE' }))}>✕</button>
          </div>
        ))}
        <form className="stage-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/stages', { method: 'POST', body: { name: newName } }); setNewName(''); }); }}>
          <input placeholder={t('stage.newName')} value={newName} onChange={(e) => setNewName(e.target.value)} required />
          <button className="primary">{t('common.add')}</button>
        </form>
        <div className="actions"><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </div>
  );
}
