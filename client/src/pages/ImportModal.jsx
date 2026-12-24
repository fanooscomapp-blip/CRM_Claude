import { useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';
import { parseCsv, guessMapping, IMPORT_FIELDS } from '../lib/csv.js';

const FIELD_LABEL = { name: 'lead.name', phone: 'lead.phone', email: 'lead.email', company: 'lead.company', value: 'lead.value', source: 'lead.source', title: 'lead.deal' };
const SAMPLE = '﻿name,phone,email,company,value,source\r\nClient name,+201000000000,client@example.com,Company name,15000,facebook\r\n';

export default function ImportModal({ pipelines, users, user, can, onClose, onDone }) {
  const stageOptions = pipelines.flatMap((p) => p.stages.map((s) => ({ id: s.id, name: pipelines.length > 1 ? `${p.name} · ${s.name}` : s.name })));
  const [rows, setRows] = useState(null); // parsed file, first row = headers
  const [mapping, setMapping] = useState({});
  const [stageId, setStageId] = useState((pipelines.find((p) => p.is_default) || pipelines[0])?.stages[0]?.id || '');
  const [ownerId, setOwnerId] = useState(user.id);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) { setError(t('err.Invalid input')); return; }
    setRows(parsed); setMapping(guessMapping(parsed[0])); setError(''); setResult(null);
  };

  const sampleLink = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'leads-sample.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const run = async () => {
    if (mapping.name === '') { setError(t('imp.noName')); return; }
    const data = rows.slice(1);
    if (data.length > 2000) { setError(t('imp.tooMany')); return; }
    const payload = data.map((r) => Object.fromEntries(IMPORT_FIELDS.filter((f) => mapping[f] !== '').map((f) => [f, (r[Number(mapping[f])] || '').trim()])));
    setBusy(true); setError('');
    try {
      const body = { rows: payload, stage_id: stageId };
      if (can('leads.assign')) body.owner_id = ownerId || null;
      setResult(await api('/leads/import', { method: 'POST', body }));
      onDone();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const headers = rows?.[0] || [];
  return (
    <div className="overlay">
      <div className="card modal wide" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('imp.title')}</h2>
        {result ? (
          <>
            <p><strong>{t('imp.done')}.</strong> {t('imp.created')}: {result.created} · {t('imp.skipped')}: {result.skipped.length}</p>
            {result.skipped.length > 0 && (
              <div className="skipped">
                {result.skipped.slice(0, 200).map((s) => <div key={s.row}>#{s.row} {s.name} — {t(`imp.reason.${s.reason}`)}</div>)}
              </div>
            )}
          </>
        ) : (
          <>
            <p className="muted">{t('imp.help')} <button type="button" className="link" onClick={sampleLink}>{t('imp.template')}</button></p>
            <input type="file" accept=".csv,text/csv" onChange={pick} aria-label={t('imp.choose')} />
            {rows && (
              <>
                <p className="muted spaced-top">{rows.length - 1} {t('imp.rows')}</p>
                <div className="map-grid">
                  {IMPORT_FIELDS.map((f) => (
                    <label key={f}>{t(FIELD_LABEL[f])}
                      <select value={mapping[f]} onChange={(e) => setMapping({ ...mapping, [f]: e.target.value })}>
                        <option value="">{t('imp.ignore')}</option>
                        {headers.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}
                      </select>
                    </label>
                  ))}
                  <label>{t('lead.stage')}
                    <select value={stageId} onChange={(e) => setStageId(e.target.value)}>{stageOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                  </label>
                  {can('leads.assign') && (
                    <label>{t('lead.owner')}
                      <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                        <option value="auto">{t('imp.autoOwner')}</option>
                        <option value="">{t('pipe.unassigned')}</option>
                        {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                <p className="muted">{t('imp.preview')}</p>
                <div className="table-wrap preview">
                  <table>
                    <thead><tr>{headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
                    <tbody>{rows.slice(1, 5).map((r, i) => <tr key={i}>{headers.map((_, j) => <td key={j}>{r[j]}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
        {error && <div className="error">{error}</div>}
        <div className="actions">
          {rows && !result && <button className="primary" disabled={busy} onClick={run}>{t('imp.run')}</button>}
          <button type="button" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}
