// Periods the dashboard and the deals list speak in: calendar days in the person's own time, both ends included.
// The week starts on the day the company chose (0 Sunday, 1 Monday, 6 Saturday).
let weekStart = 0;
export const setWeekStart = (n) => { weekStart = [0, 1, 6].includes(Number(n)) ? Number(n) : 0; };
export const getWeekStart = () => weekStart;

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const PERIODS = ['today', 'week', 'month', 'year', 'all', 'custom'];

// { from, to } for a named period, up to today. "all" has no ends.
export function periodRange(kind, custom = {}) {
  const now = new Date();
  const today = iso(now);
  if (kind === 'today') return { from: today, to: today };
  if (kind === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7)); return { from: iso(d), to: today }; }
  if (kind === 'month') return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  if (kind === 'year') return { from: iso(new Date(now.getFullYear(), 0, 1)), to: today };
  if (kind === 'custom') return { from: custom.from || '', to: custom.to || '' };
  return { from: '', to: '' };
}

// The browser's offset from UTC, as +02:00: sent along so the server reads the days the way the person does.
export const tzOffset = () => { const m = -new Date().getTimezoneOffset(); const p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0'); return `${m < 0 ? '-' : '+'}${p(m / 60)}:${p(m % 60)}`; };

// 2026-12-01 as the person's own calendar day, written the way the app writes dates; nothing for an open end.
export const dayText = (d, lang) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB') : ''; };
