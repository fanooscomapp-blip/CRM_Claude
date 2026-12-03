import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './lib/api.js';
import { t, getLang, setLang, roleLabel } from './lib/i18n.js';
import AuthPage from './pages/AuthPage.jsx';
import PipelinePage from './pages/PipelinePage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import PlatformPage from './pages/PlatformPage.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [tab, setTab] = useState('pipeline');
  const [lang, setLangState] = useState(getLang());

  const loadMe = () => api('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  useEffect(() => { if (getToken()) loadMe(); }, []);

  const toggleLang = () => { const next = lang === 'ar' ? 'en' : 'ar'; setLang(next); setLangState(next); };
  const langButton = <button className="link" onClick={toggleLang}>{t('app.lang')}</button>;

  if (loading) return <div className="center muted">{t('app.loading')}</div>;
  if (!user) {
    return <AuthPage key={lang} langButton={langButton} onAuth={(token) => { setToken(token); setLoading(true); loadMe(); }} />;
  }

  const can = (p) => !user.platform && user.permissions.includes(p);
  const logout = () => { setToken(null); setUser(null); };
  return (
    <div className="shell" key={lang}>
      <header className="topbar">
        <div className="brand">{user.platform ? t('plat.title') : user.tenant.name}</div>
        <nav>
          {!user.platform && (
            <>
              <button className={tab === 'pipeline' ? 'tab active' : 'tab'} onClick={() => setTab('pipeline')}>{t('nav.pipeline')}</button>
              <button className={tab === 'team' ? 'tab active' : 'tab'} onClick={() => setTab('team')}>{t('nav.team')}</button>
            </>
          )}
        </nav>
        <div className="who">
          <span>{user.name}{user.platform ? '' : ` · ${roleLabel(user.role)}`}</span>
          {langButton}
          <button className="link" onClick={logout}>{t('app.logout')}</button>
        </div>
      </header>
      <main>
        {user.platform ? <PlatformPage />
          : tab === 'pipeline' ? <PipelinePage user={user} can={can} /> : <TeamPage user={user} can={can} />}
      </main>
    </div>
  );
}
