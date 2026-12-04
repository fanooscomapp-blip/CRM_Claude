import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';

// Manage one pipeline (name, default, delete) and its stages; also create a new pipeline.
export default function StagesModal({ pipeline, canDelete, onClose, onChanged, onSelect }) {
  const stages = pipeline.stages;
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [newPipeline, setNewPipeline] = useState('');
  const run = async (fn) => { try { setError(''); await fn(); await onChanged(); } catch (err) { setError(err.message); } };

  const move = (i, dir) => {
    const ids = stages.map((s) => s.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    run(() => api('/stages/order', { method: 'PUT', body: { ids } }));
  };
  const removePipeline = async () => {
    if (!window.confirm(t('pl.deleteConfirm'))) return;
    try { await api(`/pipelines/${pipeline.id}`, { method: 'DELETE' }); onSelect(null); await onChanged(); onClose(); }
    catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay">
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('pipe.manageStages')}</h2>
        {error && <div className="error">{error}</div>}
        <div className="stage-row">
          <input defaultValue={pipeline.name} key={pipeline.id + pipeline.name} aria-label={t('pl.name')}
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== pipeline.name) run(() => api(`/pipelines/${pipeline.id}`, { method: 'PATCH', body: { name: v } })); }} />
          {pipeline.is_default
            ? <span className="badge active">{t('pl.default')}</span>
            : <button type="button" onClick={() => run(() => api(`/pipelines/${pipeline.id}`, { method: 'PATCH', body: { is_default: true } }))}>{t('pl.makeDefault')}</button>}
          {canDelete && !pipeline.is_default && <button type="button" className="danger" onClick={removePipeline}>{t('pl.delete')}</button>}
        </div>

        <div className="form-section">{t('pl.stages')}</div>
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
        <form className="stage-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/stages', { method: 'POST', body: { name: newName, pipeline_id: pipeline.id } }); setNewName(''); }); }}>
          <input placeholder={t('stage.newName')} value={newName} onChange={(e) => setNewName(e.target.value)} required />
          <button className="primary">{t('common.add')}</button>
        </form>

        <div className="form-section">{t('pl.new')}</div>
        <form className="stage-row" onSubmit={async (e) => {
          e.preventDefault();
          try { const p = await api('/pipelines', { method: 'POST', body: { name: newPipeline, lang: getLang() } }); setNewPipeline(''); onSelect(p.id); await onChanged(); }
          catch (err) { setError(err.message); }
        }}>
          <input placeholder={t('pl.name')} value={newPipeline} onChange={(e) => setNewPipeline(e.target.value)} required />
          <button>{t('common.add')}</button>
        </form>
        <div className="actions"><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </div>
  );
}
