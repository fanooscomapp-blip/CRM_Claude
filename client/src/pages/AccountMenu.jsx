import { useEffect, useRef, useState } from 'react';
import { t, roleLabel, initials } from '../lib/i18n.js';
import Icon from '../lib/icons.jsx';
import { useSupport, supportLink } from './SupportButton.jsx';

// The signed-in person, in the top bar: who they are, and the few things that are about them rather than
// about the work - password, language, help, signing out. Kept out of the side menu so that it stays a list
// of screens. An action left undefined (changing the password for a platform admin, help) is not offered.
export default function AccountMenu({ user, onChangePassword, onLang, onHelp, onLogout }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const support = useSupport(); // the platform's support number on WhatsApp, when it has set one
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);
  const run = (fn) => () => { setOpen(false); fn(); };
  return (
    <div className="acct" ref={box}>
      <button type="button" className="acct-button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={`${t('acct.menu')}: ${user.name}`} title={user.name}>
        <span className="avatar">{initials(user.name)}</span>
      </button>
      {open && (
        <div className="acct-panel" role="menu" aria-label={t('acct.menu')}>
          <div className="acct-who">
            <strong>{user.name}</strong>
            <small>{user.platform ? user.email : `${roleLabel(user.role)} · ${user.tenant.name}`}</small>
          </div>
          {onChangePassword && <button type="button" role="menuitem" onClick={run(onChangePassword)}><Icon name="key" size={18} /><span>{t('acct.changePassword')}</span></button>}
          <button type="button" role="menuitem" onClick={run(onLang)}><Icon name="globe" size={18} /><span>{t('app.lang')}</span></button>
          {onHelp && <button type="button" role="menuitem" onClick={run(onHelp)}><Icon name="help" size={18} /><span>{t('nav.help')}</span></button>}
          {support && !user.platform && <a role="menuitem" href={supportLink(support, user.tenant?.name)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><Icon name="inbox" size={18} /><span>{t('sup.menu')}</span></a>}
          <hr />
          <button type="button" role="menuitem" className="acct-out" onClick={run(onLogout)}><Icon name="logout" size={18} /><span>{t('app.logout')}</span></button>
        </div>
      )}
    </div>
  );
}
