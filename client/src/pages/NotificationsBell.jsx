import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateTime, relTime } from '../lib/i18n.js';
import Icon from '../lib/icons.jsx';
import { AlertPrefs } from './Reminders.jsx';

// Polls once a minute. Opening the panel marks everything as read.
export default function NotificationsBell({ goTo }) {
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const load = () => api('/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, []);
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggle = () => {
    setOpen(!open);
    if (!open && data.unread) api('/notifications/read', { method: 'POST' }).then(() => setData((d) => ({ ...d, unread: 0 }))).catch(() => {});
  };

  return (
    <div className="bell" ref={box}>
      <button className="bell-button" onClick={toggle} aria-label={t('bell.title')}>
        <Icon name="bell" size={20} />
        {data.unread > 0 && <span className="bell-count">{data.unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          <h3>{t('bell.title')}</h3>
          {data.items.length === 0 && <p className="muted">{t('bell.empty')}</p>}
          {data.items.map((n) => (
            <button key={n.id} className={n.read_at ? 'bell-item' : 'bell-item is-new'}
              onClick={() => { setOpen(false); goTo(n.type === 'lead_assigned' || n.type === 'material_opened' ? 'pipeline' : n.type === 'whatsapp_message' || n.type === 'wa_returning' ? 'inbox' : ['payment_due', 'warranty_ending', 'contract_ending', 'contract_approval_request', 'contract_approved', 'contract_rejected'].includes(n.type) ? 'contracts' : n.type.startsWith('approval_') ? 'quotes' : 'tasks'); }}>
              <span className="bell-kind">{t(`bell.${n.type}`)}</span>
              <strong>{n.title}</strong>
              <small className="muted">{n.due_at ? dateTime(n.due_at) : relTime(n.created_at)}</small>
            </button>
          ))}
          <AlertPrefs />
        </div>
      )}
    </div>
  );
}
