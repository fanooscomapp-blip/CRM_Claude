import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, sourceLabel, getLang } from '../lib/i18n.js';
import { MyTasks } from './Reminders.jsx';
import { useOnPulse } from '../lib/pulse.js';

// Sources keep one colour each wherever they appear; anything outside these six is folded into "Other".
const SOURCE_COLOR = { whatsapp: '#257de0', facebook: '#f47230', instagram: '#00b894', email: '#f2a600', manual: '#ee7fac', website: '#008a17' };
const OTHER = '#9AA7AB';
const num = (n) => Number(n).toLocaleString('en');
const dayLabel = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// New leads per day: one thin line, a faint fill, and the exact figure under the pointer.
function Trend({ data }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState(null);
  const H = 190; const L = 30; const R = 10; const T = 12; const B = 24;
  const max = Math.max(4, ...data.map((d) => d.count));
  const top = Math.ceil(max / 4) * 4;
  const x = (i) => L + (i * (w - L - R)) / (data.length - 1);
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const rtl = getLang() === 'ar';
  const px = (i) => (rtl ? w - x(i) : x(i)); // time runs with the reading direction
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(' ');
  const area = `${line} L${px(data.length - 1).toFixed(1)},${y(0)} L${px(0).toFixed(1)},${y(0)} Z`;
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const pos = e.clientX - box.left; const along = rtl ? w - pos : pos;
    setAt(Math.max(0, Math.min(data.length - 1, Math.round(((along - L) / (w - L - R)) * (data.length - 1)))));
  };
  const ticks = [0, 7, 14, 21, 29];
  return (
    <div className="viz-trend" ref={ref}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={t('dash.trend')} onMouseMove={pick} onMouseLeave={() => setAt(null)} onTouchStart={(e) => pick(e.touches[0] ? { currentTarget: e.currentTarget, clientX: e.touches[0].clientX } : e)}>
          {[0, top / 2, top].map((v) => (
            <g key={v}>
              <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="viz-grid" />
              <text x={rtl ? w - 4 : 4} y={y(v) + 4} className="viz-tick" textAnchor="start">{v}</text>
            </g>
          ))}
          {ticks.map((i) => <text key={i} x={px(i)} y={H - 6} className="viz-tick" textAnchor={i === 0 ? 'start' : i === 29 ? 'end' : 'middle'}>{dayLabel(data[i].day)}</text>)}
          <path d={area} className="viz-area" />
          <path d={line} className="viz-line" />
          {at !== null && (
            <g>
              <line x1={px(at)} x2={px(at)} y1={T} y2={y(0)} className="viz-cross" />
              <circle cx={px(at)} cy={y(data[at].count)} r="5" className="viz-dot" />
            </g>
          )}
        </svg>
      )}
      {at !== null && w > 0 && (
        <div className="viz-tip" style={{ left: Math.max(60, Math.min(w - 60, px(at))), top: Math.max(0, y(data[at].count) - 46) }}>
          <b>{num(data[at].count)}</b> {t('dash.leadsWord')}<span>{dayLabel(data[at].day)}</span>
        </div>
      )}
    </div>
  );
}

// Where leads come from. A ring with the total in the middle; the list beside it carries the names and figures.
function Sources({ data, onPick }) {
  const [hot, setHot] = useState(null);
  const parts = useMemo(() => {
    const known = data.filter((s) => SOURCE_COLOR[s.name]).map((s) => ({ key: s.name, label: sourceLabel(s.name), count: s.count, color: SOURCE_COLOR[s.name] }));
    const rest = data.filter((s) => !SOURCE_COLOR[s.name]).reduce((n, s) => n + s.count, 0);
    return rest ? [...known, { key: '', label: t('dash.other'), count: rest, color: OTHER }] : known;
  }, [data]);
  const total = parts.reduce((n, p) => n + p.count, 0);
  if (!total) return <p className="muted">{t('dash.empty')}</p>;
  const r = 54; const C = 2 * Math.PI * r; const gap = parts.length > 1 ? 2 : 0;
  let offset = 0;
  return (
    <div className="viz-donut">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={t('dash.bySource')}>
        <g transform="rotate(-90 70 70)">
          {parts.map((p) => {
            const len = (p.count / total) * C;
            const el = <circle key={p.label} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth="20" strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-offset} opacity={hot === null || hot === p.label ? 1 : 0.3} />;
            offset += len;
            return el;
          })}
        </g>
        <text x="70" y="68" textAnchor="middle" className="viz-total">{num(total)}</text>
        <text x="70" y="86" textAnchor="middle" className="viz-tick">{t('dash.leadsWord')}</text>
      </svg>
      <ul>
        {parts.map((p) => (
          <li key={p.label}>
            <button type="button" disabled={!p.key} onClick={() => onPick(p.key)} onMouseEnter={() => setHot(p.label)} onMouseLeave={() => setHot(null)} onFocus={() => setHot(p.label)} onBlur={() => setHot(null)}>
              <span className="viz-swatch" style={{ background: p.color }} />
              <span className="viz-name">{p.label}</span>
              <b>{num(p.count)}</b><span className="viz-pct">{Math.round((p.count / total) * 100)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DashboardPage({ goTo }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  // The browser's own offset goes along, so "today" on the dashboard is the person's day, not the server's.
  const tz = (() => { const m = -new Date().getTimezoneOffset(); const p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0'); return `${m < 0 ? '-' : '+'}${p(m / 60)}:${p(m % 60)}`; })();
  const load = () => api(`/dashboard?tz=${encodeURIComponent(tz)}`).then(setD).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  useOnPulse('leads', load); // the figures follow new leads and moved deals by themselves
  if (error) return <div className="error">{error}</div>;
  if (!d) return <div className="muted">{t('app.loading')}</div>;

  const maxStage = Math.max(...d.byStage.map((s) => s.count), 0);
  const closed = d.outcome.won + d.outcome.lost;
  const all = closed + d.outcome.open;
  const winRate = closed ? Math.round((d.outcome.won / closed) * 100) : null;
  const total30 = d.trend.reduce((n, x) => n + x.count, 0);
  const kpis = [
    ['dash.newLeads', num(d.month.new_leads), () => goTo('leads')],
    ['dash.won', num(d.month.won), () => goTo('pipeline')],
    ['dash.wonValue', money(d.month.won_value), () => goTo('pipeline')],
    ['dash.lost', num(d.month.lost), () => goTo('pipeline')],
  ];
  return (
    <div className="page wide dash">
      <div className="kpis">
        {kpis.map(([k, v, go]) => <button key={k} type="button" className="card kpi clickable" onClick={go}><div className="muted">{t(k)}</div><div className="kpi-value">{v}</div></button>)}
        <button type="button" className={`card kpi clickable ${d.tasks.overdue ? 'alert' : ''}`} onClick={() => goTo('tasks')}>
          <div className="muted">{t('dash.overdue')}</div><div className="kpi-value">{d.tasks.overdue}</div>
        </button>
        <button type="button" className="card kpi clickable" onClick={() => goTo('tasks')}>
          <div className="muted">{t('dash.next24')}</div><div className="kpi-value">{d.tasks.next_24h}</div>
        </button>
      </div>

      {d.myTasks && <MyTasks data={d.myTasks} goTo={goTo} onChanged={load} />}

      <div className="dash-row wide-first">
        <section className="card">
          <div className="dash-head"><h2>{t('dash.trend')}</h2><span className="muted"><b>{num(total30)}</b> {t('dash.in30')}</span></div>
          <Trend data={d.trend} />
        </section>
        <section className="card">
          <h2>{t('dash.outcome')}</h2>
          <p className="dash-big">{winRate === null ? '—' : `${winRate}%`}<span>{t('dash.winRate')}</span></p>
          {all > 0 && (
            <div className="viz-split" role="img" aria-label={t('dash.outcome')}>
              {[['won', d.outcome.won], ['open', d.outcome.open], ['lost', d.outcome.lost]].filter(([, n]) => n > 0).map(([k, n]) => <div key={k} className={k} style={{ flexGrow: n }} title={`${t(`dash.o.${k}`)}: ${num(n)}`} />)}
            </div>
          )}
          <ul className="viz-keys">
            {[['won', d.outcome.won, '✓'], ['open', d.outcome.open, '•'], ['lost', d.outcome.lost, '✕']].map(([k, n, mark]) => <li key={k}><span className={`viz-mark ${k}`}>{mark}</span>{t(`dash.o.${k}`)}<b>{num(n)}</b></li>)}
          </ul>
        </section>
      </div>

      <div className="dash-row">
        <section className="card">
          <h2>{t('dash.byStage')}</h2>
          {d.byStage.map((s) => (
            <button key={s.id} type="button" className="bar-row pick" onClick={() => goTo('leads', { stage_id: s.id })} title={t('dash.openList')}>
              <span className="bar-label">{s.name}</span>
              <div className="bar"><div style={{ width: `${maxStage && s.count ? Math.max(2, (s.count / maxStage) * 100) : 0}%` }} /></div>
              <span className="bar-num">{num(s.count)} · {money(s.value)}</span>
            </button>
          ))}
        </section>
        <section className="card">
          <h2>{t('dash.bySource')}</h2>
          <Sources data={d.bySource} onPick={(source) => goTo('leads', { source })} />
        </section>
      </div>

      {d.lostReasons?.length > 0 && (
        <section className="card">
          <h2>{t('dash.lostWhy')}</h2>
          {d.lostReasons.map((r) => (
            <button key={r.code} type="button" className="bar-row pick lost" onClick={() => goTo('leads', { status: 'lost', lost_reason_code: r.code })} title={t('dash.openList')}>
              <span className="bar-label">{t(`lost.r.${r.code}`)}</span>
              <div className="bar"><div style={{ width: `${Math.max(2, (r.count / d.lostReasons[0].count) * 100)}%` }} /></div>
              <span className="bar-num">{num(r.count)}</span>
            </button>
          ))}
        </section>
      )}

      <section className="card">
        <h2>{t('dash.byOwner')}</h2>
        {d.byOwner.length === 0 ? <p className="muted">{t('dash.empty')}</p> : (
          <table className="pickable">
            <thead><tr><th>{t('team.name')}</th><th>{t('dash.count')}</th><th>{t('dash.wonCol')}</th><th>{t('dash.value')}</th></tr></thead>
            <tbody>{d.byOwner.map((o) => (
              <tr key={o.id || 'none'} tabIndex={0} role="link" onClick={() => goTo('leads', { owner_id: o.id || 'none' })} onKeyDown={(e) => { if (e.key === 'Enter') goTo('leads', { owner_id: o.id || 'none' }); }}>
                <td>{o.name || t('pipe.unassigned')}</td><td>{num(o.count)}</td><td>{num(o.won)}</td><td>{money(o.won_value)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}
