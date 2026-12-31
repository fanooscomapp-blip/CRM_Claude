import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken, setToken } from './lib/api.js';
import { setWeekStart } from './lib/period.js';
import { startChat } from './lib/wa.js';
import NumberPick from './pages/NumberPick.jsx';
import { t, getLang, setLang, roleLabel, initials } from './lib/i18n.js';
import Icon from './lib/icons.jsx';
import AuthPage from './pages/AuthPage.jsx';
import NotificationsBell from './pages/NotificationsBell.jsx';
import AccountMenu from './pages/AccountMenu.jsx';
import LegalPage from './pages/LegalPage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import Logo from './lib/Logo.jsx';
import { hasSignupReturn, isPopupReturn } from './lib/facebook.js';
import { usePulse, pulseNow, pulseEnable } from './lib/pulse.js';
import { applyTheme, cachedTheme, rememberTheme } from './lib/theme.js';
import Reminders from './pages/Reminders.jsx';
import { HELP_FOR, helpKeyFor } from './lib/helpMap.js';
import SupportButton from './pages/SupportButton.jsx';

// Screens behind the sign-in are fetched when first opened, so a visitor to the public page downloads only that page.
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const PipelinePage = lazy(() => import('./pages/PipelinePage.jsx'));
const LeadsPage = lazy(() => import('./pages/LeadsPage.jsx'));
const ContactsPage = lazy(() => import('./pages/ContactsPage.jsx'));
const CustomersPage = lazy(() => import('./pages/CustomersPage.jsx'));
const TasksPage = lazy(() => import('./pages/TasksPage.jsx'));
const TeamPage = lazy(() => import('./pages/TeamPage.jsx'));
const InboxPage = lazy(() => import('./pages/InboxPage.jsx'));
const QuotesPage = lazy(() => import('./pages/QuotesPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));
const PlatformPage = lazy(() => import('./pages/PlatformPage.jsx'));
const ChangePasswordModal = lazy(() => import('./pages/ChangePasswordModal.jsx'));
const IntakePage = lazy(() => import('./pages/IntakePage.jsx'));
const SubscriptionPanel = lazy(() => import('./pages/SubscriptionPanel.jsx'));
const LibraryPage = lazy(() => import('./pages/LibraryPage.jsx'));
const HelpPage = lazy(() => import('./pages/HelpPage.jsx'));
const HelpPanel = lazy(() => import('./pages/HelpPage.jsx').then((m) => ({ default: m.HelpPanel })));
const ContractsPage = lazy(() => import('./pages/ContractsPage.jsx'));

// The side menu, in groups that fold. The first group has no heading: it is the home screen alone.
const NAV_GROUPS = [
  [null, ['dashboard']],
  ['sales', ['pipeline', 'quotes', 'tasks']],
  ['clients', ['customers', 'contacts', 'contracts']],
  ['comms', ['inbox', 'review', 'library']],
  ['admin', ['team', 'settings']],
  [null, ['help']],
];
const TABS = [...NAV_GROUPS.flatMap(([, keys]) => keys), 'leads'];
// The deals have one menu item and two views: the board (pipeline) and the list (leads). Two icons beside the title
// switch between them, and the menu opens whichever was used last.
const DEALS_VIEW_KEY = 'crm_deals_view';
const dealsView = () => { try { return localStorage.getItem(DEALS_VIEW_KEY) === 'leads' ? 'leads' : 'pipeline'; } catch { return 'pipeline'; } };
const menuKey = (tab) => (tab === 'leads' ? 'pipeline' : tab); // the menu item a screen belongs to
const NAV_CLOSED_KEY = 'crm_nav_closed';
const navClosed = () => { try { const v = JSON.parse(localStorage.getItem(NAV_CLOSED_KEY)); return Array.isArray(v) ? v : ['admin']; } catch { return ['admin']; } };
const MOBILE_TABS = ['dashboard', 'pipeline', 'inbox', 'tasks']; // the phone's bottom bar; everything else sits under "More"
// ?reset=... (forgot password) and ?invite=... (new teammate) both lead to the choose-a-password screen.
const linkFromUrl = () => { const p = new URLSearchParams(window.location.search); return p.get('admin_invite') ? { token: p.get('admin_invite'), invite: true, admin: true } : p.get('invite') ? { token: p.get('invite'), invite: true } : p.get('reset') ? { token: p.get('reset') } : null; };
const resetTokenFromUrl = () => linkFromUrl()?.token || null;

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()) && !resetTokenFromUrl() && !isPopupReturn);
  // The open page lives in the address (#inbox), so a refresh stays where it was and the back button works.
  const fromHash = () => { const k = window.location.hash.slice(1); return TABS.includes(k) ? k : null; };
  const [helpFor, setHelpFor] = useState(null); // the screen whose help panel is open
  const [tab, setTabState] = useState(hasSignupReturn ? 'settings' : fromHash() || dealsView()); // returning from Meta's WhatsApp sign-in lands on settings
  const setTab = (k) => { setTabState(k); if (window.location.hash !== `#${k}`) window.history.pushState(null, '', `#${k}`); };
  useEffect(() => { const back = () => { const k = fromHash(); if (k) setTabState(k); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [leadsFilter, setLeadsFilter] = useState(null); // set when the dashboard opens the leads list on one source, stage or owner
  const goTo = (k, filter) => { setLeadsFilter(filter || null); setTab(k); };
  const openMenu = (k) => goTo(k === 'pipeline' ? dealsView() : k); // the deals open on the view used last
  // Switching view keeps what was being searched: each view reports its search and owner filter here.
  const dealsFilter = useRef({});
  const noteFilter = useCallback((f) => { dealsFilter.current = f; }, []);
  const switchView = (k) => {
    try { localStorage.setItem(DEALS_VIEW_KEY, k); } catch { /* private mode: the choice lasts for this visit */ }
    const f = dealsFilter.current || {};
    const keep = Object.fromEntries(Object.entries({ q: f.q, owner_id: k === 'pipeline' && f.owner_id === 'none' ? '' : f.owner_id }).filter(([, v]) => v));
    goTo(k, Object.keys(keep).length ? keep : null);
  };
  const [lang, setLangState] = useState(getLang());
  const [changingPassword, setChangingPassword] = useState(false);
  const [resetToken, setResetToken] = useState(resetTokenFromUrl());
  const [chatId, setChatId] = useState(null);
  // How many people wait in the review queue, shown next to its menu entry and kept current by the pulse.
  const [waiting, setWaiting] = useState(0);
  const refreshWaiting = () => pulseNow();
  const [unread, setUnread] = useState(0); // unread WhatsApp messages in the conversations this person can see
  const [approvals, setApprovals] = useState(0); // quotes waiting for this person's approval
  const [contractApprovals, setContractApprovals] = useState(0); // and contracts
  const [closed, setClosed] = useState(navClosed); // menu groups this person keeps folded, remembered on this device
  const toggleGroup = (g) => setClosed((cur) => { const next = cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]; try { localStorage.setItem(NAV_CLOSED_KEY, JSON.stringify(next)); } catch { /* private mode */ } return next; });
  usePulse((now) => { if (user && !user.platform) { setWaiting(now.waiting); setUnread(now.unread || 0); setApprovals(now.approvals || 0); setContractApprovals(now.contract_approvals || 0); } });
  useEffect(() => { pulseEnable(user && !user.platform); return () => pulseEnable(false); }, [user?.id, user?.platform]);
  // The company's own colours and logo, only inside its workspace: the public pages and the platform console keep the product's.
  const [branding, setBranding] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    if (!user || user.platform) { applyTheme(null); setBranding(null); return undefined; }
    applyTheme(cachedTheme());
    const take = (b) => { setBranding(b); applyTheme(b.theme); rememberTheme(b.theme); };
    api('/settings/branding').then(take).catch(() => {});
    const onChange = (e) => take(e.detail);
    window.addEventListener('branding', onChange);
    return () => window.removeEventListener('branding', onChange);
  }, [user?.id, user?.platform]);
  // Open (or start) the WhatsApp conversation with a contact from anywhere in the app.
  const openChat = async (contactId) => { const id = await startChat(contactId); if (id) { setChatId(id); setTab('inbox'); } }; // with several numbers and no chat yet, it asks which one

  const [settingsStart, setSettingsStart] = useState('integrations'); // which settings tab opens (the trial bar opens the subscription)
  const [expired, setExpired] = useState(false);   // the company's trial or paid period ended
  const [entry, setEntry] = useState(null);         // visitor left the public page for sign-in or sign-up: { start, plan, country }
  const loadMe = () => api('/auth/me').then((u) => { setExpired(false); setWeekStart(u.tenant?.week_start); setUser(u); }).catch((err) => { if (err.status === 402) setExpired(true); else setToken(null); }).finally(() => setLoading(false));
  // The link in the "confirm your email" message: confirm, sign in, and drop the code from the address bar.
  const [verifyToken] = useState(() => new URLSearchParams(window.location.search).get('verify'));
  useEffect(() => { if (getToken() && !resetToken && !verifyToken) loadMe(); }, []);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!verifyToken) return;
    setLoading(true);
    window.history.replaceState(null, '', window.location.pathname);
    api('/auth/verify', { method: 'POST', body: { token: verifyToken } })
      .then((r) => { setToken(r.token); return loadMe(); })
      .catch((err) => { setNotice(err.message); setEntry({ start: 'login' }); setLoading(false); });
  }, []);

  const toggleLang = () => { const next = lang === 'ar' ? 'en' : 'ar'; setLang(next); setLangState(next); };
  const langButton = <button type="button" className="link" onClick={toggleLang}>{t('app.lang')}</button>;
  const clearReset = () => { window.history.replaceState(null, '', window.location.pathname); setResetToken(null); };

  const legal = { '/privacy': 'privacy', '/terms': 'terms', '/about': 'about', '/contact': 'contact', '/refund': 'refund' }[window.location.pathname.replace(/\/$/, '')];
  if (isPopupReturn) return <div className="center muted">{t('es.popupDone')}</div>; // the small Meta sign-in window, on its way to closing
  if (legal) return <LegalPage key={lang} kind={legal} langButton={langButton} />;
  if (loading) return <div className="center muted">{t('app.loading')}</div>;
  if (expired && !resetToken) {
    return (
      <div className="expired-page" key={lang}>
        <div className="card">
          <h1>{t('sub.expiredTitle')}</h1>
          <p>{t('sub.expiredBody')}</p>
          <div className="actions">
            <button className="primary" onClick={() => { setLoading(true); loadMe(); }}>{t('sub.retry')}</button>
            {langButton}
            <button className="link" onClick={() => { setToken(null); setExpired(false); }}>{t('app.logout')}</button>
          </div>
        </div>
        <Suspense fallback={null}><SubscriptionPanel /></Suspense>
      </div>
    );
  }
  if (!user || resetToken) {
    // Visitors see the public page first; sign-in and sign-up open from it.
    if (!resetToken && !entry && !hasSignupReturn) return <><LandingPage key={lang} langButton={langButton} onEnter={setEntry} /><SupportButton /></>;
    return (
      <AuthPage key={lang} notice={notice} langButton={langButton} resetToken={resetToken} isInvite={Boolean(linkFromUrl()?.invite)} isAdminInvite={Boolean(linkFromUrl()?.admin)} onResetDone={clearReset}
        start={entry?.start} plan={entry?.plan} country={entry?.country} onBack={resetToken ? null : () => setEntry(null)}
        onAuth={(token, remember) => { setToken(token, remember); setLoading(true); loadMe(); }} />
    );
  }

  const can = (p) => !user.platform && user.permissions.includes(p);
  const logout = () => { setToken(null); setUser(null); setEntry(null); rememberTheme(null); };
  // Days left of a free trial that has not been followed by a paid period.
  const sub = user.subscription;
  const trialDays = sub?.trial_ends_at && !sub.paid_until ? Math.max(0, Math.ceil((new Date(sub.trial_ends_at) - Date.now()) / 864e5)) : null;
  const allowed = (k) => (k !== 'settings' || can('settings.manage') || can('integrations.manage')) && (k !== 'review' || can('leads.create'));
  const groups = NAV_GROUPS.map(([g, keys]) => [g, keys.filter(allowed)]).filter(([, keys]) => keys.length);
  // What waits behind each menu item.
  const countOf = (k) => ({ review: waiting, quotes: approvals, contracts: contractApprovals, inbox: unread }[k] || 0);
  const pages = {
    dashboard: <DashboardPage user={user} can={can} goTo={goTo} />,
    pipeline: <PipelinePage key={`b${JSON.stringify(leadsFilter)}`} initial={leadsFilter} onFilter={noteFilter} user={user} can={can} openChat={openChat} goTo={goTo} />,
    inbox: <InboxPage user={user} can={can} goTo={setTab} openId={chatId} onOpened={() => setChatId(null)} />,
    review: <IntakePage can={can} onChanged={refreshWaiting} />,
    leads: <LeadsPage key={JSON.stringify(leadsFilter)} initial={leadsFilter} onFilter={noteFilter} user={user} can={can} openChat={openChat} />,
    customers: <CustomersPage user={user} can={can} openChat={openChat} />,
    contacts: <ContactsPage user={user} can={can} openChat={openChat} />,
    quotes: <QuotesPage user={user} can={can} />,
    library: <LibraryPage can={can} />,
    help: <HelpPage who={user.tenant?.name} />,
    contracts: <ContractsPage user={user} can={can} openChat={openChat} />,
    tasks: <TasksPage user={user} can={can} />,
    team: <TeamPage user={user} can={can} />,
    settings: <SettingsPage key={settingsStart} startTab={settingsStart} user={user} can={can} />,
  };
  return (
    <div className={user.platform ? 'shell' : 'shell tenant'} key={lang}>
      <aside className="sidebar">
        {branding?.logo ? <div className="side-logo own"><img src={branding.logo} alt={user.tenant.name} /></div> : <div className="side-logo"><Logo size={26} onDark /></div>}
        <div className="brand">{user.platform ? t('plat.title') : user.tenant.name}</div>
        <nav>
          {!user.platform && groups.map(([g, all]) => {
            const keys = all.filter((k) => k !== 'help'); // help lives in the account menu of the top bar
            if (!keys.length) return null;
            // A folded group still shows how much is waiting inside it; the group holding the open screen never folds.
            const folded = g && closed.includes(g) && !keys.includes(menuKey(tab));
            const inside = keys.reduce((n, k) => n + countOf(k), 0);
            return (
              <div key={g || keys[0]} className="nav-group">
                {g && (
                  <button type="button" className="nav-head" onClick={() => toggleGroup(g)} aria-expanded={!folded}>
                    <span>{t(`nav.g.${g}`)}</span>{folded && inside > 0 && <span className="nav-count">{inside}</span>}<span className="nav-chev" aria-hidden="true">{folded ? '+' : '–'}</span>
                  </button>
                )}
                {!folded && keys.map((k) => (
                  <button key={k} className={menuKey(tab) === k ? 'nav-item active' : 'nav-item'} onClick={() => openMenu(k)}>
                    <Icon name={k} /><span>{t(`nav.${k}`)}</span>{countOf(k) > 0 && <span className="nav-count">{countOf(k)}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        {branding?.logo && <div className="side-foot"><p className="powered" dir="ltr">Powered by TalentLink CRM</p></div>}
      </aside>
      <div className="main">
        <header className="pagebar">
          <h1>{user.platform ? t('plat.title') : t(`nav.${menuKey(tab)}`)}</h1>
          {!user.platform && menuKey(tab) === 'pipeline' && (
            <div className="view-switch" role="group" aria-label={t('view.switch')}>
              {[['pipeline', 'view.board'], ['leads', 'view.list']].map(([k, label]) => (
                <button key={k} type="button" className={tab === k ? 'active' : ''} aria-pressed={tab === k} aria-label={t(label)} title={t(label)} onClick={() => { if (tab !== k) switchView(k); }}>
                  <Icon name={k} size={18} />
                </button>
              ))}
            </div>
          )}
          <div className="pagebar-end">
            {!user.platform && tab !== 'help' && HELP_FOR[helpKeyFor(tab)] && (
              <button type="button" className="help-here" onClick={() => setHelpFor(helpKeyFor(tab))} title={t('help.forScreen')} aria-label={t('help.forScreen')}>
                <Icon name="help" /><span>{t('help.short')}</span>
              </button>
            )}
            {!user.platform && <NotificationsBell goTo={setTab} />}
            <AccountMenu user={user} onLang={toggleLang} onLogout={logout}
              onChangePassword={user.platform ? undefined : () => setChangingPassword(true)} onHelp={user.platform ? undefined : () => setTab('help')} />
          </div>
        </header>
        {trialDays !== null && <p className="trial-bar">{t('sub.trial')} {trialDays} {t('sub.days')}{can('settings.manage') && <button type="button" className="link" onClick={() => { setSettingsStart('subscription'); setTab('settings'); }}>{t('subs.see')}</button>}</p>}
        <main><Suspense fallback={<div className="center muted">{t('app.loading')}</div>}>{user.platform ? <PlatformPage /> : pages[tab]}</Suspense></main>
        {!user.platform && <NumberPick />}
      </div>
      {/* Phones: the side menu becomes a bar at the bottom with the four everyday screens, and a sheet for the rest. */}
      {!user.platform && (
        <nav className="mbar" aria-label={t('nav.more')}>
          {MOBILE_TABS.map((k) => (
            <button key={k} type="button" className={menuKey(tab) === k && !moreOpen ? 'active' : ''} onClick={() => { setMoreOpen(false); openMenu(k); }}>
              <span className="mbar-icon"><Icon name={k} />{k === 'inbox' && unread > 0 && <span className="nav-count">{unread > 99 ? '99+' : unread}</span>}</span>
              <span>{t(`nav.m.${k}`)}</span>
            </button>
          ))}
          <button type="button" className={moreOpen || !MOBILE_TABS.includes(menuKey(tab)) ? 'active' : ''} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen}>
            <span className="mbar-icon"><Icon name="menu" />{waiting + approvals + contractApprovals > 0 && <span className="nav-count">{waiting + approvals + contractApprovals}</span>}</span>
            <span>{t('nav.more')}</span>
          </button>
        </nav>
      )}
      {!user.platform && moreOpen && (
        <div className="msheet" role="dialog" aria-label={t('nav.more')}>
          <div className="msheet-head">
            {branding?.logo ? <img src={branding.logo} alt="" /> : <Logo size={24} />}
            <div><strong>{user.tenant.name}</strong><small>{user.name} · {roleLabel(user.role)}</small></div>
          </div>
          {groups.map(([g, keys]) => {
            const rest = keys.filter((k) => !MOBILE_TABS.includes(k));
            return rest.length === 0 ? null : (
              <div key={g || keys[0]} className="msheet-group">
                {g && <h3>{t(`nav.g.${g}`)}</h3>}
                <div className="msheet-grid">
                  {rest.map((k) => (
                    <button key={k} type="button" className={tab === k ? 'active' : ''} onClick={() => { setMoreOpen(false); goTo(k); }}>
                      <Icon name={k} /><span>{t(`nav.${k}`)}</span>{countOf(k) > 0 && <span className="nav-count">{countOf(k)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <div className="msheet-foot">
            <button type="button" onClick={() => { setMoreOpen(false); setChangingPassword(true); }}>{t('acct.changePassword')}</button>
            {langButton}
            <button type="button" onClick={logout}>{t('app.logout')}</button>
          </div>
        </div>
      )}
      {!user.platform && <Reminders goTo={goTo} />}
      <Suspense fallback={null}>{helpFor && <HelpPanel screen={helpFor} title={helpFor.startsWith('settings.') ? t(`set.tab.${helpFor.slice(9)}`) : t(`nav.${tab}`)} onClose={() => setHelpFor(null)} onAll={() => { setHelpFor(null); setTab('help'); }} />}</Suspense>
      <Suspense fallback={null}>{changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}</Suspense>
    </div>
  );
}
