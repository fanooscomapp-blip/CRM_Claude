import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateTime } from '../lib/i18n.js';
import { useOnPulse, pulseNow } from '../lib/pulse.js';
import Icon from '../lib/icons.jsx';

// A short two-note chime, made in the browser (no sound file). Browsers allow it once the person has clicked anywhere.
function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    const ctx = new Ctx();
    [[880, 0], [1175, 0.16]].forEach(([freq, at]) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq; osc.connect(gain); gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at); gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + at + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.4);
      osc.start(ctx.currentTime + at); osc.stop(ctx.currentTime + at + 0.42);
    });
    setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch { /* no audio: the window still shows */ }
}
// "in 10 min" / "5 min late" / "now"
function gap(due) {
  const min = Math.round((new Date(due) - Date.now()) / 60000);
  const span = (n) => (n >= 1440 ? `${Math.round(n / 1440)} ${t('rem.d')}` : n >= 60 ? `${Math.round(n / 60)} ${t('rem.h')}` : `${n} ${t('rem.m')}`);
  return min > 0 ? { text: `${t('rem.in')} ${span(min)}`, late: false } : min < 0 ? { text: `${t('rem.late')} ${span(-min)}`, late: true } : { text: t('rem.now'), late: false };
}
const canNotify = () => typeof Notification !== 'undefined';

// The reminder window, like a calendar's: it rises over whatever screen is open when a task's reminder time comes,
// and stays until each task is done, snoozed or dismissed.
export default function Reminders({ goTo }) {
  const [items, setItems] = useState([]);
  const [perm, setPerm] = useState(canNotify() ? Notification.permission : 'denied');
  const [, tick] = useState(0);
  const seen = useRef(new Set());
  const load = () => api('/reminders').then((list) => {
    const fresh = list.filter((x) => !seen.current.has(x.id));
    list.forEach((x) => seen.current.add(x.id));
    setItems(list);
    if (!fresh.length) return;
    chime();
    // The system notification reaches the person when the CRM is in a background tab.
    if (canNotify() && Notification.permission === 'granted' && document.hidden) {
      fresh.forEach((x) => { try { new Notification(x.title, { body: [x.lead_name, dateTime(x.due_at)].filter(Boolean).join(' · '), tag: x.id }); } catch { /* not supported here */ } });
    }
  }).catch(() => {});
  useEffect(() => { load(); const timer = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(timer); }, []);
  useOnPulse('due', load);
  if (!items.length) return null;

  const act = async (x, path, body) => {
    setItems((list) => list.filter((y) => y.id !== x.id));
    try { await api(path, body); } catch { /* it comes back on the next check */ }
    pulseNow();
  };
  const done = (x) => act(x, `/tasks/${x.id}`, { method: 'PATCH', body: { done: true } });
  const snooze = (x, minutes) => { seen.current.delete(x.id); act(x, `/tasks/${x.id}/remind`, { method: 'POST', body: { action: 'snooze', minutes } }); };
  const dismiss = (x) => act(x, `/tasks/${x.id}/remind`, { method: 'POST', body: { action: 'dismiss' } });

  return (
    <aside className="rem" role="alertdialog" aria-label={t('rem.title')}>
      <header className="rem-head">
        <strong><Icon name="bell" size={17} /> {t('rem.title')} <span className="nav-count">{items.length}</span></strong>
        {items.length > 1 && <button type="button" className="link" onClick={() => items.forEach(dismiss)}>{t('rem.dismissAll')}</button>}
      </header>
      <div className="rem-list">
        {items.map((x) => {
          const g = gap(x.due_at);
          return (
            <div key={x.id} className="rem-item">
              <div className="rem-top">
                <span className="tag">{t(`task.type.${x.type}`)}</span>
                <span className={g.late ? 'rem-gap late' : 'rem-gap'}>{g.text}</span>
                <button type="button" className="rem-x" onClick={() => dismiss(x)} aria-label={t('rem.dismiss')} title={t('rem.dismiss')}>✕</button>
              </div>
              <strong className="rem-title">{x.title}</strong>
              <small className="muted">{[x.lead_name, dateTime(x.due_at)].filter(Boolean).join(' · ')}</small>
              <div className="rem-acts">
                <button type="button" className="primary" onClick={() => done(x)}>{t('rem.done')}</button>
                <button type="button" onClick={() => { dismiss(x); goTo('tasks'); }}>{t('rem.open')}</button>
                <select value="" onChange={(e) => snooze(x, Number(e.target.value))} aria-label={t('rem.snooze')}>
                  <option value="" disabled>{t('rem.snooze')}</option>
                  <option value="5">5 {t('rem.m')}</option><option value="10">10 {t('rem.m')}</option><option value="30">30 {t('rem.m')}</option>
                  <option value="60">1 {t('rem.h')}</option><option value="1440">{t('rem.tomorrow')}</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
      {canNotify() && perm === 'default' && (
        <button type="button" className="rem-perm" onClick={() => Notification.requestPermission().then(setPerm)}>{t('rem.allow')}</button>
      )}
    </aside>
  );
}

// What each person wants by email, inside the notifications menu.
export function AlertPrefs() {
  const [f, setF] = useState(null);
  const [perm, setPerm] = useState(canNotify() ? Notification.permission : 'denied');
  useEffect(() => { api('/me/alerts').then(setF).catch(() => {}); }, []);
  if (!f) return null;
  const set = (k) => (e) => { const next = { ...f, [k]: e.target.checked }; setF(next); api('/me/alerts', { method: 'PUT', body: next }).catch(() => setF(f)); };
  return (
    <div className="bell-prefs">
      <strong>{t('rem.prefs')}</strong>
      <label className="check"><input type="checkbox" checked={f.email_reminders} onChange={set('email_reminders')} />{t('rem.mailEach')}</label>
      <label className="check"><input type="checkbox" checked={f.email_digest} onChange={set('email_digest')} />{t('rem.mailDigest')}</label>
      {canNotify() && perm === 'default' && <button type="button" className="link" onClick={() => Notification.requestPermission().then(setPerm)}>{t('rem.allow')}</button>}
      {perm === 'granted' && <small className="muted">{t('rem.allowed')}</small>}
    </div>
  );
}

// Dashboard: my late tasks and today's, by name, each closed with one press; a manager also sees what is late in the team.
export function MyTasks({ data, goTo, onChanged }) {
  const [gone, setGone] = useState([]);
  const done = async (x) => { setGone((g) => [...g, x.id]); try { await api(`/tasks/${x.id}`, { method: 'PATCH', body: { done: true } }); onChanged(); pulseNow(); } catch { setGone((g) => g.filter((id) => id !== x.id)); } };
  const col = (key, list, who) => {
    const rows = list.filter((x) => !gone.includes(x.id));
    return (
      <div className={`mt-col ${key}`}>
        <h3>{t(`mt.${key}`)} <span className="mt-n">{rows.length}</span></h3>
        {rows.length === 0 && <p className="muted">{t(`mt.${key}.none`)}</p>}
        {rows.map((x) => (
          <div key={x.id} className="mt-row">
            {!who && <button type="button" className="mt-check" onClick={() => done(x)} aria-label={t('rem.done')} title={t('rem.done')} />}
            <button type="button" className="mt-open" onClick={() => goTo('tasks')}>
              <strong>{x.title}</strong>
              <small className="muted">{[who ? x.assignee_name : null, x.lead_name, dateTime(x.due_at)].filter(Boolean).join(' · ')}</small>
            </button>
            <span className="tag">{t(`task.type.${x.type}`)}</span>
          </div>
        ))}
      </div>
    );
  };
  return (
    <section className="card mt">
      <div className="subs-head"><h2>{t('mt.title')}</h2><button type="button" className="link" onClick={() => goTo('tasks')}>{t('mt.all')}</button></div>
      <div className={data.team.length ? 'mt-grid three' : 'mt-grid'}>
        {col('overdue', data.overdue)}{col('today', data.today)}{data.team.length > 0 && col('team', data.team, true)}
      </div>
    </section>
  );
}
