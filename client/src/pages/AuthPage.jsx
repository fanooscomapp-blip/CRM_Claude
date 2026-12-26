import { guessCountry } from '../lib/countries.js';
import { pixelOnPublicPage, pixelTrack } from '../lib/pixel.js';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import Logo from '../lib/Logo.jsx';

// Cloudflare's "are you a person" box, shown on signup when the platform has switched it on.
function HumanCheck({ siteKey, onToken, resetKey }) {
  const box = useRef(null);
  const id = useRef(null);
  useEffect(() => {
    let gone = false;
    const draw = () => {
      if (gone || !box.current || id.current !== null) return;
      id.current = window.turnstile.render(box.current, { sitekey: siteKey, language: getLang(), size: 'flexible', callback: onToken, 'expired-callback': () => onToken(''), 'error-callback': () => onToken('') });
    };
    if (window.turnstile) draw();
    else {
      let tag = document.getElementById('cf-turnstile-js');
      if (!tag) { tag = document.createElement('script'); tag.id = 'cf-turnstile-js'; tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; tag.async = true; document.head.appendChild(tag); }
      tag.addEventListener('load', draw);
    }
    return () => { gone = true; if (id.current !== null && window.turnstile) { window.turnstile.remove(id.current); id.current = null; } };
  }, [siteKey]);
  // An answer works once: after a refused signup, ask again.
  useEffect(() => { if (resetKey && id.current !== null && window.turnstile) window.turnstile.reset(id.current); }, [resetKey]);
  return <div ref={box} className="human-check" />;
}

// modes: login | register | pending | verify | forgot | forgotSent | reset | resetDone
export default function AuthPage({ onAuth, langButton, resetToken, isInvite, isAdminInvite, onResetDone, start = 'login', plan, country, onBack, notice }) {
  const [mode, setMode] = useState(resetToken ? 'reset' : start);
  useEffect(() => { pixelOnPublicPage(); }, []);
  const [form, setForm] = useState({ company: '', name: '', phone: '', email: '', password: '', website: '' });
  const [error, setError] = useState(notice || '');
  const [resent, setResent] = useState(false);
  const [remember, setRemember] = useState(() => { try { return localStorage.getItem('crm_remember') === '1'; } catch { return false; } }); // the last choice on this device
  const [siteKey, setSiteKey] = useState(null);
  const [human, setHuman] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => { api('/public/plans').then((r) => setSiteKey(r.captcha_site_key || null)).catch(() => {}); }, []);
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null); // between the password and the code of a two-step sign-in
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const go = (m) => { setMode(m); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mode === 'login') {
        const r = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password, remember } });
        try { localStorage.setItem('crm_remember', remember ? '1' : '0'); } catch { /* private mode */ }
        // A platform admin with two-step sign-in gets a ticket first; the code from their app completes it.
        if (r.mfa) { setTicket(r.ticket); setForm((f) => ({ ...f, code: '' })); setMode('mfa'); } else onAuth(r.token, remember);
      } else if (mode === 'mfa') {
        const r = await api('/auth/mfa', { method: 'POST', body: { ticket, code: form.code || '' } });
        onAuth(r.token, false);
      } else if (mode === 'register') {
        const r = await api('/auth/register', { method: 'POST', body: { ...form, ...(human ? { captcha: human } : {}), lang: getLang(), ...(plan ? { plan_id: plan.id } : {}), ...((country || guessCountry()) !== 'OTHER' ? { country: country || guessCountry() } : {}) } });
        pixelTrack('CompleteRegistration'); // lets an ad campaign count sign-ups (only when the platform set a Pixel)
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
      if (mode === 'register') { setHuman(''); setTries((n) => n + 1); }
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

  const title = { login: 'auth.login', mfa: 'mfa.title', register: 'auth.register', forgot: 'auth.forgotTitle', reset: isInvite ? 'auth.inviteTitle' : 'auth.resetTitle' }[mode];
  const action = { login: 'auth.signIn', mfa: 'mfa.verify', register: 'auth.create', forgot: 'auth.sendLink', reset: 'common.save' }[mode];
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
            <label>{t('auth.phone')}<input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="01012345678" value={form.phone} onChange={set('phone')} required minLength={8} maxLength={30} /></label>
            {/* Not for people: left empty by a person, filled in by sign-up scripts. */}
            <input className="hp-field" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set('website')} />
          </>
        )}
        {mode !== 'reset' && mode !== 'mfa' && <label>{t('auth.email')}<input type="email" dir="ltr" value={form.email} onChange={set('email')} required /></label>}
        {mode === 'mfa' && (
          <>
            <p className="muted">{t('mfa.enterHelp')}</p>
            <label>{t('mfa.code')}
              <input dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus value={form.code || ''} onChange={set('code')} required minLength={6} maxLength={20} placeholder="123456" className="mfa-input" />
            </label>
            <small className="muted">{t('mfa.recoveryHint')}</small>
          </>
        )}
        {mode !== 'forgot' && mode !== 'mfa' && (
          <label>{mode === 'reset' ? t('acct.new') : t('auth.password')}
            <input type="password" dir="ltr" value={form.password} onChange={set('password')} required minLength={mode === 'login' ? 1 : 8} />
          </label>
        )}
        {mode === 'login' && <label className="check remember"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />{t('auth.remember')}</label>}
        {error && <div className="error">{error}</div>}
        {mode === 'register' && siteKey && <HumanCheck siteKey={siteKey} onToken={setHuman} resetKey={tries} />}
        <button className="primary" disabled={busy || (mode === 'register' && siteKey && !human)}>{t(action)}</button>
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
