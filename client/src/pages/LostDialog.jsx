import { useState } from 'react';
import { t } from '../lib/i18n.js';

export const LOST_REASONS = ['price', 'competitor', 'unqualified', 'no_response', 'no_budget', 'timing', 'other'];

// Asked whenever a deal is closed as lost: the reason is what later shows why deals are being lost.
export default function LostDialog({ name, onConfirm, onClose }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="overlay top">
      <form className="card modal small" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onConfirm({ lost_reason_code: code, lost_reason: note.trim() || null }); }}>
        <h2>{t('lost.title')}</h2>
        {name && <p className="muted">{name}</p>}
        <div className="reason-grid" role="radiogroup" aria-label={t('lost.reason')}>
          {LOST_REASONS.map((r) => (
            <label key={r} className={code === r ? 'reason active' : 'reason'}>
              <input type="radio" name="lost-reason" value={r} checked={code === r} onChange={() => setCode(r)} required />{t(`lost.r.${r}`)}
            </label>
          ))}
        </div>
        <label>{t('lost.note')}<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
        <div className="actions">
          <button className="primary" disabled={!code}>{t('lost.confirm')}</button>
          <button type="button" onClick={onClose}>{t('common.close')}</button>
        </div>
      </form>
    </div>
  );
}
