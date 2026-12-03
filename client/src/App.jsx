import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './lib/api.js';
import { roleLabel } from './lib/labels.js';
import AuthPage from './pages/AuthPage.jsx';
import PipelinePage from './pages/PipelinePage.jsx';
import TeamPage from './pages/TeamPage.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [tab, setTab] = useState('pipeline');

  const loadMe = () => api('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  useEffect(() => { if (getToken()) loadMe(); }, []);

  if (loading) return <div className="center muted">جارٍ التحميل…</div>;
  if (!user) return <AuthPage onAuth={(token) => { setToken(token); setLoading(true); loadMe(); }} />;

  const can = (p) => user.permissions.includes(p);
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{user.tenant.name}</div>
        <nav>
          <button className={tab === 'pipeline' ? 'tab active' : 'tab'} onClick={() => setTab('pipeline')}>البايبلاين</button>
          <button className={tab === 'team' ? 'tab active' : 'tab'} onClick={() => setTab('team')}>الفريق والصلاحيات</button>
        </nav>
        <div className="who">
          <span>{user.name} · {roleLabel(user.role)}</span>
          <button className="link" onClick={() => { setToken(null); setUser(null); }}>خروج</button>
        </div>
      </header>
      <main>{tab === 'pipeline' ? <PipelinePage user={user} can={can} /> : <TeamPage user={user} can={can} />}</main>
    </div>
  );
}
