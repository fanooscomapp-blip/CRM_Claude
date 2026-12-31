import { useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import { getWeekStart } from '../lib/period.js';

// Reply outside working hours, for one WhatsApp number: its own days, hours, time zone, holidays,
// waiting time and message. The customer gets it once per closed period, and not if someone answered first.
const ZONES = [
  ['Africa/Cairo', 'القاهرة', 'Cairo'], ['Asia/Riyadh', 'الرياض', 'Riyadh'], ['Asia/Dubai', 'دبي', 'Dubai'], ['Asia/Kuwait', 'الكويت', 'Kuwait'],
  ['Asia/Qatar', 'الدوحة', 'Doha'], ['Asia/Bahrain', 'المنامة', 'Manama'], ['Asia/Muscat', 'مسقط', 'Muscat'], ['Asia/Amman', 'عمّان', 'Amman'],
  ['Asia/Beirut', 'بيروت', 'Beirut'], ['Asia/Baghdad', 'بغداد', 'Baghdad'], ['Africa/Tripoli', 'طرابلس', 'Tripoli'], ['Africa/Tunis', 'تونس', 'Tunis'],
  ['Africa/Algiers', 'الجزائر', 'Algiers'], ['Africa/Casablanca', 'الدار البيضاء', 'Casablanca'], ['Europe/Istanbul', 'إسطنبول', 'Istanbul'], ['Europe/London', 'لندن', 'London'],
];
const DELAYS = [0, 5, 10, 15, 30];
const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo'; } catch { return 'Africa/Cairo'; } };
const blank = () => ({ enabled: false, days: [0, 1, 2, 3, 4], from: '09:00', to: '17:00', tz: deviceZone(), holidays: [], delay: 5, message: '' });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Is this schedule inside its working hours right now, on the number's own clock? (The same rule the server applies.)
function openNow(a) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: a.tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    if (a.holidays.includes(`${p.year}-${p.month}-${p.day}`)) return false;
    const now = `${p.hour}:${p.minute}`;
    return a.days.includes(DOW[p.weekday]) && now >= a.from && now < a.to;
  } catch { return null; }
}

export default function AwaySettings({ number, onSaved }) {
  const stored = number.away ? { ...blank(), ...number.away } : blank();
  const [a, setA] = useState(stored);
  const [day, setDay] = useState('');
  const [msg, setMsg] = useState(null);
  const lang = getLang();
  const set = (k, v) => { setA((cur) => ({ ...cur, [k]: v })); setMsg(null); };
  const dayName = (d) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + d))); // 1 Jan 2023 was a Sunday
  const dateText = (d) => new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const order = Array.from({ length: 7 }, (_, i) => (getWeekStart() + i) % 7);
  const zones = ZONES.some(([z]) => z === a.tz) ? ZONES : [[a.tz, a.tz, a.tz], ...ZONES];
  const toggleDay = (d) => set('days', a.days.includes(d) ? a.days.filter((x) => x !== d) : [...a.days, d].sort());
  const addDay = () => { if (day && !a.holidays.includes(day)) set('holidays', [...a.holidays, day].sort()); setDay(''); };
  const problem = a.from >= a.to ? t('away.errHours') : a.enabled && !a.message.trim() ? t('away.errMessage') : null;
  const state = openNow(a);

  const save = async (e) => {
    e.preventDefault();
    if (problem) { setMsg({ ok: false, text: problem }); return; }
    try {
      await api(`/whatsapp/numbers/${number.id}`, { method: 'PATCH', body: { away: { ...a, message: a.message.trim() } } });
      setMsg({ ok: true, text: t('smtp.saved') });
      await onSaved();
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };

  return (
    <details className="wa-away">
      <summary><span>{t('away.title')}</span><span className={`badge ${stored.enabled ? 'ok' : ''}`}>{stored.enabled ? t('away.on') : t('away.off')}</span></summary>
      <form onSubmit={save}>
        <p className="muted">{t('away.help')}</p>
        <label className="check"><input type="checkbox" checked={a.enabled} onChange={(e) => { set('enabled', e.target.checked); if (e.target.checked && !a.message) set('message', t('away.default')); }} />{t('away.enable')}</label>

        <fieldset className="away-set">
          <legend>{t('away.days')}</legend>
          <div className="away-days">
            {order.map((d) => <label key={d} className={`away-day ${a.days.includes(d) ? 'on' : ''}`}><input type="checkbox" checked={a.days.includes(d)} onChange={() => toggleDay(d)} />{dayName(d)}</label>)}
          </div>
        </fieldset>

        <div className="away-row">
          <label>{t('away.from')}<input type="time" dir="ltr" required value={a.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label>{t('away.to')}<input type="time" dir="ltr" required value={a.to} onChange={(e) => set('to', e.target.value)} /></label>
          <label>{t('away.tz')}<select value={a.tz} onChange={(e) => set('tz', e.target.value)}>{zones.map(([z, ar, en]) => <option key={z} value={z}>{lang === 'ar' ? ar : en}</option>)}</select></label>
        </div>
        {state != null && <p className="muted away-now">{t('away.now')} <b>{state ? t('away.nowOpen') : t('away.nowClosed')}</b></p>}

        <fieldset className="away-set">
          <legend>{t('away.holidays')}</legend>
          <div className="away-add"><input type="date" dir="ltr" value={day} aria-label={t('away.holidays')} onChange={(e) => setDay(e.target.value)} /><button type="button" disabled={!day} onClick={addDay}>{t('away.addHoliday')}</button></div>
          {a.holidays.length === 0 ? <p className="muted cust-hint">{t('away.noHolidays')}</p> : (
            <ul className="away-holidays">
              {a.holidays.map((d) => <li key={d}><span>{dateText(d)}</span><button type="button" className="link" aria-label={`${t('common.delete')} ${dateText(d)}`} onClick={() => set('holidays', a.holidays.filter((x) => x !== d))}>✕</button></li>)}
            </ul>
          )}
        </fieldset>

        <label className="away-delay">{t('away.delay')}
          <select value={a.delay} onChange={(e) => set('delay', Number(e.target.value))}>
            {[...new Set([...DELAYS, a.delay])].sort((x, y) => x - y).map((m) => <option key={m} value={m}>{m === 0 ? t('away.delayNow') : t('away.minutes').replace('{n}', m)}</option>)}
          </select>
        </label>
        <p className="muted cust-hint">{t('away.delayHelp')}</p>

        <label>{t('away.message')}
          <textarea rows={4} maxLength={1000} value={a.message} placeholder={t('away.default')} onChange={(e) => set('message', e.target.value)} />
        </label>
        {number.mode === 'coexistence' && <p className="muted cust-hint">{t('away.coexNote')}</p>}

        {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
        {!same(a, stored) && <div className="actions"><button className="primary">{t('common.save')}</button></div>}
      </form>
    </details>
  );
}
