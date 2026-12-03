import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, sourceLabel } from '../lib/i18n.js';

const Bar = ({ value, max }) => <div className="bar"><div style={{ width: `${max && value ? Math.max(2, (value / max) * 100) : 0}%` }} /></div>;

export default function DashboardPage({ goTo }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="error">{error}</div>;
  if (!d) return <div className="muted">{t('app.loading')}</div>;

  const maxStage = Math.max(...d.byStage.map((s) => s.count), 0);
  const maxSource = Math.max(...d.bySource.map((s) => s.count), 0);
  const kpis = [
    ['dash.newLeads', d.month.new_leads], ['dash.won', d.month.won], ['dash.wonValue', money(d.month.won_value)], ['dash.lost', d.month.lost],
  ];
  return (
    <div className="page wide">
      <div className="kpis">
        {kpis.map(([k, v]) => <div key={k} className="card kpi"><div className="muted">{t(k)}</div><div className="kpi-value">{v}</div></div>)}
        <button className={`card kpi clickable ${d.tasks.overdue ? 'alert' : ''}`} onClick={() => goTo('tasks')}>
          <div className="muted">{t('dash.overdue')}</div><div className="kpi-value">{d.tasks.overdue}</div>
        </button>
        <button className="card kpi clickable" onClick={() => goTo('tasks')}>
          <div className="muted">{t('dash.next24')}</div><div className="kpi-value">{d.tasks.next_24h}</div>
        </button>
      </div>
      <div className="grid2">
        <section className="card">
          <h2>{t('dash.byStage')}</h2>
          {d.byStage.map((s) => (
            <div key={s.id} className="bar-row">
              <span className="bar-label">{s.name}</span><Bar value={s.count} max={maxStage} />
              <span className="bar-num">{s.count} · {money(s.value)}</span>
            </div>
          ))}
        </section>
        <section className="card">
          <h2>{t('dash.bySource')}</h2>
          {d.bySource.length === 0 && <p className="muted">{t('dash.empty')}</p>}
          {d.bySource.map((s) => (
            <div key={s.name} className="bar-row">
              <span className="bar-label">{sourceLabel(s.name)}</span><Bar value={s.count} max={maxSource} /><span className="bar-num">{s.count}</span>
            </div>
          ))}
        </section>
      </div>
      <section className="card">
        <h2>{t('dash.byOwner')}</h2>
        {d.byOwner.length === 0 ? <p className="muted">{t('dash.empty')}</p> : (
          <table>
            <thead><tr><th>{t('team.name')}</th><th>{t('dash.count')}</th><th>{t('dash.wonCol')}</th><th>{t('dash.value')}</th></tr></thead>
            <tbody>{d.byOwner.map((o) => <tr key={o.name}><td>{o.name || t('pipe.unassigned')}</td><td>{o.count}</td><td>{o.won}</td><td>{money(o.won_value)}</td></tr>)}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}
