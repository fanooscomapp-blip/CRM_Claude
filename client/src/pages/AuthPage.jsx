import { useState } from 'react';
import { api } from '../lib/api.js';

export default function AuthPage({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ company: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = mode === 'login' ? { email: form.email, password: form.password } : form;
      const { token } = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body });
      onAuth(token);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <h1>{mode === 'login' ? 'تسجيل الدخول' : 'تسجيل شركة جديدة'}</h1>
        {mode === 'register' && (
          <>
            <label>اسم الشركة<input value={form.company} onChange={set('company')} required /></label>
            <label>اسمك<input value={form.name} onChange={set('name')} required /></label>
          </>
        )}
        <label>البريد الإلكتروني<input type="email" dir="ltr" value={form.email} onChange={set('email')} required /></label>
        <label>كلمة المرور<input type="password" dir="ltr" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : 1} /></label>
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={busy}>{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
        <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
          {mode === 'login' ? 'شركة جديدة؟ أنشئ حساباً' : 'لديك حساب؟ سجّل الدخول'}
        </button>
      </form>
    </div>
  );
}
