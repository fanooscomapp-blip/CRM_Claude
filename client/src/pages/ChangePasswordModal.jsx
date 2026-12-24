import { useState } from 'react';
import { api, setToken } from '../lib/api.js';
import { t } from '../lib/i18n.js';

export default function ChangePasswordModal({ onClose }) {
  const [form, setForm] = useState({ current: '', password: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/auth/change-password', { method: 'POST', body: form });
      // Other devices are signed out; this one continues with the new session, kept where the old one was.
      if (r?.token) { let remembered = false; try { remembered = Boolean(localStorage.getItem('crm_token')); } catch { /* storage blocked */ } setToken(r.token, remembered); }
      setDone(true); setError('');
    }
    catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay">
      <form className="card modal small" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('acct.changePassword')}</h2>
        {done ? <p>{t('acct.changed')}</p> : (
          <>
            <label>{t('acct.current')}<input type="password" dir="ltr" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} required /></label>
            <label>{t('acct.new')}<input type="password" dir="ltr" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} /></label>
          </>
        )}
        {error && <div className="error">{error}</div>}
        <div className="actions">
          {!done && <button className="primary">{t('common.save')}</button>}
          <button type="button" onClick={onClose}>{t('common.close')}</button>
        </div>
      </form>
    </div>
  );
}
