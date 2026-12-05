import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import { priceFor } from '../lib/countries.js';

const day = (d) => new Date(d).toLocaleDateString(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));

function Meter({ label, used, max }) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <div className="bar-row">
      <span className="bar-label">{label}</span>
      <div className="bar" role="img" aria-label={`${used} / ${max || '∞'}`}>{max ? <div style={{ width: `${pct}%`, background: pct >= 90 ? 'var(--danger)' : undefined }} /> : null}</div>
      <span className="bar-num">{Number(used).toLocaleString('en')} / {max ? Number(max).toLocaleString('en') : t('subs.unlimited')}</span>
    </div>
  );
}

// The company's own subscription: where it stands, what it uses, and asking for another plan.
// There is no online payment: a request reaches the platform team, who activate the plan.
export default function SubscriptionPanel() {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [yearly, setYearly] = useState(false);
  const [busy, setBusy] = useState('');
  const load = () => api('/subscription').then((r) => { setS(r); if (r.request?.cycle === 'yearly') setYearly(true); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!s) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted">{t('app.loading')}</p>}</section>;

  const ar = getLang() === 'ar';
  const nameOf = (p) => (ar ? p.name : p.name_en || p.name);
  const status = s.expired ? ['suspended', t('subs.ended')]
    : s.paid_until ? ['active', `${t('subs.paidUntil')} ${day(s.paid_until)}`]
    : s.trial_ends_at ? ['pending', `${t('subs.trialUntil')} ${day(s.trial_ends_at)} (${daysLeft(s.trial_ends_at)} ${t('sub.days')})`]
    : ['active', t('subs.open')];
  const ask = async (plan) => {
    setBusy(plan.id); setError('');
    try { await api('/subscription/request', { method: 'POST', body: { plan_id: plan.id, cycle: yearly ? 'yearly' : 'monthly' } }); await load(); }
    catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const asked = s.request && s.plans.find((p) => p.id === s.request.plan_id);

  return (
    <>
      <section className="card">
        <h2>{t('subs.title')}</h2>
        <p className="subs-now"><strong>{s.plan ? nameOf(s.plan) : t('subs.noPlan')}</strong> <span className={`badge ${status[0]}`}>{status[1]}</span></p>
        <Meter label={t('subs.users')} used={s.usage.users} max={s.plan?.max_users} />
        <Meter label={t('subs.leads')} used={s.usage.leads} max={s.plan?.max_leads} />
        {asked && <p className="ok-note">{t('subs.asked')} <strong>{nameOf(asked)}</strong> ({t(s.request.cycle === 'yearly' ? 'land.yearly' : 'land.monthly')}). {t('subs.askedNext')}</p>}
        {error && <p className="error">{error}</p>}
      </section>

      {s.plans.length > 0 && (
        <section className="card">
          <div className="subs-head">
            <h2>{t('subs.plans')}</h2>
            <div className="seg" role="group" aria-label={t('land.billing')}>
              <button type="button" className={yearly ? '' : 'active'} aria-pressed={!yearly} onClick={() => setYearly(false)}>{t('land.monthly')}</button>
              <button type="button" className={yearly ? 'active' : ''} aria-pressed={yearly} onClick={() => setYearly(true)}>{t('land.yearly')}</button>
            </div>
          </div>
          <p className="muted">{t('subs.how')}</p>
          <ul className="subs-plans">
            {s.plans.map((p) => {
              const price = priceFor(p, s.country);
              const value = price && (yearly ? price.yearly : price.monthly);
              const current = s.plan?.id === p.id;
              const pending = s.request?.plan_id === p.id && (s.request.cycle === 'yearly') === yearly;
              return (
                <li key={p.id} className={current ? 'current' : ''}>
                  <h3>{nameOf(p)}</h3>
                  <p className="subs-price">{value == null ? t('land.contact') : <><b dir="ltr">{Number(value).toLocaleString('en')}</b> <span>{price.currency} / {p.price_model === 'per_user' ? `${t('land.perUser')} / ` : ''}{yearly ? t('land.year') : t('land.month')}</span></>}</p>
                  <ul className="lp-points">
                    <li>{p.max_users ? `${t('land.upTo')} ${p.max_users} ${t('land.users')}` : t('land.unlimitedUsers')}</li>
                    <li>{p.max_leads ? `${t('land.upTo')} ${Number(p.max_leads).toLocaleString('en')} ${t('land.leads')}` : t('land.unlimitedLeads')}</li>
                    <li className={p.features?.whatsapp ? '' : 'no'}>{t('land.p.whatsapp')}</li>
                    <li className={p.features?.meta ? '' : 'no'}>{t('land.p.meta')}</li>
                    <li className={p.features?.ai ? '' : 'no'}>{t('land.p.ai')}</li>
                  </ul>
                  {pending ? <span className="badge pending">{t('subs.sent')}</span>
                    : s.can_request ? <button type="button" className={current ? '' : 'primary'} disabled={busy === p.id} onClick={() => ask(p)}>{t(current ? (s.paid_until && !s.expired ? 'subs.renew' : 'subs.subscribe') : 'subs.ask')}</button>
                    : current ? <span className="badge active">{t('subs.current')}</span> : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
