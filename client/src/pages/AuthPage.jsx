import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';

export default function AuthPage({ onAuth, langButton }) {
  const [mode, setMode] = useState('login'); // login | register | pending
  const [form, setForm] = useState({ company: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mode === 'login') {
        const { token } = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password } });
        onAuth(token);
      } else {
        await api('/auth/register', { method: 'POST', body: { ...form, lang: getLang() } });
        setMode('pending');
      }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  if (mode === 'pending') {
    return (
      <div className="center">
        <div className="card auth">
          <h1>{t('auth.pendingTitle')}</h1>
          <p>{t('auth.pendingBody')}</p>
          <button className="link" onClick={() => setMode('login')}>{t('auth.toLogin')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <div className="auth-head"><h1>{mode === 'login' ? t('auth.login') : t('auth.register')}</h1>{langButton}</div>
        {mode === 'register' && (
          <>
            <label>{t('auth.company')}<input value={form.company} onChange={set('company')} required /></label>
            <label>{t('auth.yourName')}<input value={form.name} onChange={set('name')} required /></label>
          </>
        )}
        <label>{t('auth.email')}<input type="email" dir="ltr" value={form.email} onChange={set('email')} required /></label>
        <label>{t('auth.password')}<input type="password" dir="ltr" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} /></label>
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={busy}>{mode === 'login' ? t('auth.signIn') : t('auth.create')}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
          {mode === 'login' ? t('auth.toRegister') : t('auth.toLogin')}
        </button>
      </form>
    </div>
  );
}
