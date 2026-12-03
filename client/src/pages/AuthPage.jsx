import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';

// modes: login | register | pending | forgot | forgotSent | reset | resetDone
export default function AuthPage({ onAuth, langButton, resetToken, isInvite, onResetDone }) {
  const [mode, setMode] = useState(resetToken ? 'reset' : 'login');
  const [form, setForm] = useState({ company: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const go = (m) => { setMode(m); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mode === 'login') {
        const { token } = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password } });
        onAuth(token);
      } else if (mode === 'register') {
        await api('/auth/register', { method: 'POST', body: { ...form, lang: getLang() } });
        setMode('pending');
      } else if (mode === 'forgot') {
        await api('/auth/forgot', { method: 'POST', body: { email: form.email, lang: getLang() } });
        setMode('forgotSent');
      } else if (mode === 'reset') {
        await api('/auth/reset', { method: 'POST', body: { token: resetToken, password: form.password } });
        setMode('resetDone');
      }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const backToLogin = () => { if (resetToken) onResetDone(); go('login'); };
  const message = { pending: ['auth.pendingTitle', 'auth.pendingBody'], forgotSent: ['auth.forgotTitle', 'auth.forgotSent'], resetDone: isInvite ? ['auth.inviteTitle', 'auth.inviteDone'] : ['auth.resetTitle', 'auth.resetDone'] }[mode];
  if (message) {
    return (
      <div className="center">
        <div className="card auth">
          <h1>{t(message[0])}</h1>
          <p>{t(message[1])}</p>
          <button className="link" onClick={backToLogin}>{t('auth.back')}</button>
        </div>
      </div>
    );
  }

  const title = { login: 'auth.login', register: 'auth.register', forgot: 'auth.forgotTitle', reset: isInvite ? 'auth.inviteTitle' : 'auth.resetTitle' }[mode];
  const action = { login: 'auth.signIn', register: 'auth.create', forgot: 'auth.sendLink', reset: 'common.save' }[mode];
  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <div className="auth-head"><h1>{t(title)}</h1>{langButton}</div>
        {mode === 'register' && (
          <>
            <label>{t('auth.company')}<input value={form.company} onChange={set('company')} required /></label>
            <label>{t('auth.yourName')}<input value={form.name} onChange={set('name')} required /></label>
          </>
        )}
        {mode !== 'reset' && <label>{t('auth.email')}<input type="email" dir="ltr" value={form.email} onChange={set('email')} required /></label>}
        {mode !== 'forgot' && (
          <label>{mode === 'reset' ? t('acct.new') : t('auth.password')}
            <input type="password" dir="ltr" value={form.password} onChange={set('password')} required minLength={mode === 'login' ? 1 : 8} />
          </label>
        )}
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={busy}>{t(action)}</button>
        {mode === 'login' && <button type="button" className="link" onClick={() => go('forgot')}>{t('auth.forgot')}</button>}
        {mode === 'login' && <button type="button" className="link" onClick={() => go('register')}>{t('auth.toRegister')}</button>}
        {mode !== 'login' && <button type="button" className="link" onClick={backToLogin}>{mode === 'register' ? t('auth.toLogin') : t('auth.back')}</button>}
        <p className="legal-links"><a href="/privacy">{getLang() === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}</a> · <a href="/terms">{getLang() === 'ar' ? 'شروط الخدمة' : 'Terms of Service'}</a></p>
      </form>
    </div>
  );
}
