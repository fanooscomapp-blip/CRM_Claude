import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import { COUNTRIES, guessCountry, priceFor } from '../lib/countries.js';
import Icon from '../lib/icons.jsx';
import Logo from '../lib/Logo.jsx';

// The product's own pipeline, drawn small: what a visitor is signing up for, shown rather than described.
function PipelinePreview() {
  const cols = [
    { stage: t('land.stageNew'), deals: [[t('land.dealA'), 'whatsapp'], [t('land.dealB'), 'facebook']] },
    { stage: t('land.stageTalk'), deals: [[t('land.dealC'), 'email']] },
    { stage: t('land.stageQuote'), deals: [[t('land.dealD'), 'instagram'], [t('land.dealE'), 'whatsapp']] },
  ];
  return (
    <div className="lp-board" aria-hidden="true">
      {cols.map((c) => (
        <div key={c.stage} className="lp-col">
          <div className="lp-stage">{c.stage}</div>
          {c.deals.map(([name, src]) => (
            <div key={name} className="lp-deal"><strong>{name}</strong><span className={`lp-src lp-${src}`}>{t(`src.${src}`)}</span></div>
          ))}
        </div>
      ))}
    </div>
  );
}

const GROUPS = [
  { key: 'in', items: [['inbox', 'wa'], ['megaphone', 'meta'], ['mail', 'email'], ['review', 'review']] },
  { key: 'team', items: [['pipeline', 'pipeline'], ['team', 'distribution'], ['tasks', 'tasks'], ['settings', 'roles']] },
  { key: 'close', items: [['quotes', 'quotes'], ['spark', 'ai'], ['dashboard', 'reports'], ['contacts', 'contacts']] },
];

export default function LandingPage({ langButton, onEnter }) {
  const ar = getLang() === 'ar';
  const [data, setData] = useState(null);
  const [country, setCountry] = useState(guessCountry());
  const [yearly, setYearly] = useState(false);
  useEffect(() => { api('/public/plans').then(setData).catch(() => setData({ plans: [], signup_mode: 'trial' })); }, []);
  const enter = (start, plan) => onEnter({ start, plan, country });
  const plans = data?.plans || [];
  const amount = (plan) => {
    const p = priceFor(plan, country);
    const value = p && (yearly ? p.yearly : p.monthly);
    return value == null ? null : { text: Number(value).toLocaleString('en'), currency: p.currency };
  };

  return (
    <div className="lp">
      <header className="lp-top">
        <a className="lp-brand" href="/" aria-label="TalentLink CRM"><Logo size={34} onDark /></a>
        <nav>
          <a href="#features">{t('land.navFeatures')}</a>
          <a href="#pricing">{t('land.navPricing')}</a>
          {langButton}
          <button type="button" onClick={() => enter('login')}>{t('auth.signIn')}</button>
          <button type="button" className="primary" onClick={() => enter('register')}>{t('land.start')}</button>
        </nav>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-text">
          <h1>{t('land.heroTitle')}</h1>
          <p>{t('land.heroBody')}</p>
          <div className="lp-cta">
            <button type="button" className="lp-go" onClick={() => enter('register')}>{t('land.start')}</button>
            <a href="#pricing">{t('land.seePricing')}</a>
          </div>
          <p className="lp-note">{data?.signup_mode === 'approval' ? t('land.noteApproval') : t('land.noteTrial')}</p>
        </div>
        <PipelinePreview />
      </section>

      <section id="features" className="lp-section">
        <h2>{t('land.featuresTitle')}</h2>
        {GROUPS.map((g) => (
          <div key={g.key} className="lp-group">
            <div className="lp-group-head"><h3>{t(`land.g.${g.key}`)}</h3><p>{t(`land.g.${g.key}.d`)}</p></div>
            <dl>
              {g.items.map(([icon, k]) => (
                <div key={k}><dt><Icon name={icon} size={18} />{t(`land.f.${k}`)}</dt><dd>{t(`land.f.${k}.d`)}</dd></div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      <section id="pricing" className="lp-section lp-pricing">
        <div className="lp-pricing-head">
          <h2>{t('land.pricingTitle')}</h2>
          <div className="lp-controls">
            <label>{t('land.country')}
              <select value={country} onChange={(e) => setCountry(e.target.value)}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{ar ? c.ar : c.en}</option>)}
              </select>
            </label>
            <div className="seg" role="group" aria-label={t('land.billing')}>
              <button type="button" className={yearly ? '' : 'active'} onClick={() => setYearly(false)}>{t('land.monthly')}</button>
              <button type="button" className={yearly ? 'active' : ''} onClick={() => setYearly(true)}>{t('land.yearly')}</button>
            </div>
          </div>
        </div>
        {data && plans.length === 0 ? (
          <div className="lp-empty"><p>{t('land.noPlans')}</p><button type="button" className="primary" onClick={() => enter('register')}>{t('land.start')}</button></div>
        ) : (
          <ul className="lp-plans">
            {plans.map((p) => {
              const a = amount(p);
              return (
                <li key={p.id} className={p.is_featured ? 'featured' : ''}>
                  {p.is_featured && <span className="lp-flag">{t('land.popular')}</span>}
                  <h3>{ar ? p.name : (p.name_en || p.name)}</h3>
                  <p className="lp-tag">{ar ? p.tagline : (p.tagline_en || p.tagline)}</p>
                  <p className="lp-price">
                    {a ? <><b dir="ltr">{a.text}</b> <span>{a.currency} / {p.price_model === 'per_user' ? `${t('land.perUser')} / ` : ''}{yearly ? t('land.year') : t('land.month')}</span></> : <span>{t('land.contact')}</span>}
                  </p>
                  <ul className="lp-points">
                    <li>{p.max_users ? `${t('land.upTo')} ${p.max_users} ${t('land.users')}` : t('land.unlimitedUsers')}</li>
                    <li>{p.max_leads ? `${t('land.upTo')} ${Number(p.max_leads).toLocaleString('en')} ${t('land.leads')}` : t('land.unlimitedLeads')}</li>
                    <li>{t('land.core')}</li>
                    <li className={p.features?.whatsapp ? '' : 'no'}>{t('land.p.whatsapp')}</li>
                    <li className={p.features?.meta ? '' : 'no'}>{t('land.p.meta')}</li>
                    <li className={p.features?.ai ? '' : 'no'}>{t('land.p.ai')}</li>
                  </ul>
                  <button type="button" className={p.is_featured ? 'lp-go' : ''} onClick={() => enter('register', p)}>
                    {data.signup_mode !== 'approval' && p.trial_days > 0 ? `${t('land.tryFor')} ${p.trial_days} ${t('land.trialDays')}` : t('land.choose')}
                  </button>
                  {data.signup_mode !== 'approval' && p.trial_days > 0 && <p className="no-card">{t('land.noCard')}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="lp-close">
        <h2>{t('land.closeTitle')}</h2>
        <button type="button" className="lp-go" onClick={() => enter('register')}>{t('land.start')}</button>
      </section>

      <footer className="lp-foot">
        <span className="lp-foot-brand"><Logo size={22} /> © {new Date().getFullYear()}</span>
        <span><a href="/privacy">{t('land.privacy')}</a> · <a href="/terms">{t('land.terms')}</a></span>
      </footer>
    </div>
  );
}
