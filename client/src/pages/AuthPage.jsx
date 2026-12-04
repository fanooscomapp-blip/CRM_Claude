import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import Logo from '../lib/Logo.jsx';

// modes: login | register | pending | verify | forgot | forgotSent | reset | resetDone
export default function AuthPage({ onAuth, langButton, resetToken, isInvite, isAdminInvite, onResetDone, start = 'login', plan, country, onBack, notice }) {
  const [mode, setMode] = useState(resetToken ? 'reset' : start);
  const [form, setForm] = useState({ company: '', name: '', email: '', password: '', website: '' });
  const [error, setError] = useState(notice || '');
  const [resent, setResent] = useState(false);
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
        const r = await api('/auth/register', { method: 'POST', body: { ...form, lang: getLang(), ...(plan ? { plan_id: plan.id } : {}), ...(country && country !== 'OTHER' ? { country } : {}) } });
        if (r.token) onAuth(r.token); else setMode(r.status === 'verify' ? 'verify' : 'pending'); // confirm the email first, or wait for approval
      } else if (mode === 'forgot') {
        await api('/auth/forgot', { method: 'POST', body: { email: form.email, lang: getLang() } });
        setMode('forgotSent');
      } else if (mode === 'reset') {
        await api(isAdminInvite ? '/auth/admin-invite' : '/auth/reset', { method: 'POST', body: { token: resetToken, password: form.password } });
        setMode('resetDone');
      }
    } catch (err) {
      if (mode === 'login' && err.message === t('err.Email not verified')) { setError(''); setMode('verify'); } else setError(err.message);
    } finally { setBusy(false); }
  };
  const resend = async () => {
    setBusy(true); setError('');
    try { await api('/auth/resend-verification', { method: 'POST', body: { email: form.email, lang: getLang() } }); setResent(true); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const backToLogin = () => { if (resetToken) onResetDone(); go('login'); };
  const message = { pending: ['auth.pendingTitle', 'auth.pendingBody'], verify: ['auth.verifyTitle', 'auth.verifyBody'], forgotSent: ['auth.forgotTitle', 'auth.forgotSent'], resetDone: isInvite ? ['auth.inviteTitle', 'auth.inviteDone'] : ['auth.resetTitle', 'auth.resetDone'] }[mode];
  if (message) {
    return (
      <div className="center">
        <div className="card auth">
          <span className="auth-logo"><Logo size={30} /></span>
          <h1>{t(message[0])}</h1>
          <p>{t(message[1])}</p>
          {mode === 'verify' && (
            <>
              <p className="muted" dir="ltr">{form.email}</p>
              {resent ? <p className="ok-note">{t('auth.verifyResent')}</p> : <button type="button" disabled={busy} onClick={resend}>{t('auth.verifyResend')}</button>}
              {error && <div className="error">{error}</div>}
            </>
          )}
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
        <span className="auth-logo"><Logo size={30} /></span>
        <div className="auth-head"><h1>{t(title)}</h1>{langButton}</div>
        {mode === 'register' && plan && <p className="chosen-plan">{t('land.chosenPlan')}: <strong>{getLang() === 'en' ? (plan.name_en || plan.name) : plan.name}</strong>{plan.trial_days > 0 && ` · ${plan.trial_days} ${t('land.trialDays')}`}</p>}
        {mode === 'register' && (
          <>
            <label>{t('auth.company')}<input value={form.company} onChange={set('company')} required /></label>
            <label>{t('auth.yourName')}<input value={form.name} onChange={set('name')} required /></label>
            {/* Not for people: left empty by a person, filled in by sign-up scripts. */}
            <input className="hp-field" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set('website')} />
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
        {mode === 'register' && <p className="no-card">{t('land.noCard')}</p>}
        {mode === 'login' && <button type="button" className="link" onClick={() => go('forgot')}>{t('auth.forgot')}</button>}
        {mode === 'login' && <button type="button" className="link" onClick={() => go('register')}>{t('auth.toRegister')}</button>}
        {mode !== 'login' && <button type="button" className="link" onClick={backToLogin}>{mode === 'register' ? t('auth.toLogin') : t('auth.back')}</button>}
        {onBack && <button type="button" className="link" onClick={onBack}>{t('land.backHome')}</button>}
        <p className="legal-links"><a href="/privacy">{getLang() === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}</a> · <a href="/terms">{getLang() === 'ar' ? 'شروط الخدمة' : 'Terms of Service'}</a></p>
      </form>
    </div>
  );
}
