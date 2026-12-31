import { useEffect, useState } from 'react';
import { pixelOnPublicPage } from '../lib/pixel.js';
import { api } from '../lib/api.js';
import { t, getLang } from '../lib/i18n.js';
import { COUNTRIES, guessCountry, priceFor } from '../lib/countries.js';
import Icon from '../lib/icons.jsx';
import Logo from '../lib/Logo.jsx';
import { COPY } from '../lib/landingCopy.js';
import { LiveBoard, ReviewScene, DistributeScene, ChatScene, QuoteScene } from './LandingScenes.jsx';

const SCENES = [ReviewScene, DistributeScene, ChatScene, QuoteScene];

const GROUPS = [
  { key: 'in', items: [['inbox', 'wa'], ['megaphone', 'meta'], ['mail', 'email'], ['review', 'review']] },
  { key: 'team', items: [['pipeline', 'pipeline'], ['team', 'distribution'], ['tasks', 'tasks'], ['settings', 'roles']] },
  { key: 'close', items: [['quotes', 'quotes'], ['spark', 'ai'], ['dashboard', 'reports'], ['contacts', 'contacts']] },
];

export default function LandingPage({ langButton, onEnter }) {
  useEffect(() => { pixelOnPublicPage(); }, []);
  const ar = getLang() === 'ar';
  const c = COPY[ar ? 'ar' : 'en'];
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
        <a className="lp-brand" href={getLang() === 'ar' ? '/' : '/en'} aria-label="TalentLink CRM"><Logo size={34} onDark /></a>
        <nav>
          <a href="#how">{c.navHow}</a>
          <a href="#features">{t('land.navFeatures')}</a>
          <a href="#pricing">{t('land.navPricing')}</a>
          <a href="#faq">{c.navFaq}</a>
          {langButton}
          <button type="button" onClick={() => enter('login')}>{t('auth.signIn')}</button>
          <button type="button" className="primary" onClick={() => enter('register')}>{t('land.start')}</button>
        </nav>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-text">
          <h1>{c.heroTitle}</h1>
          <p>{c.heroBody}</p>
          <div className="lp-cta">
            <button type="button" className="lp-go" onClick={() => enter('register')}>{t('land.start')}</button>
            <a href="#how">{c.navHow}</a>
          </div>
          <p className="lp-note">{data?.signup_mode === 'approval' ? t('land.noteApproval') : t('land.noteTrial')}</p>
        </div>
        <LiveBoard c={c} />
      </section>

      <section className="lp-channels" aria-labelledby="lp-ch">
        <h2 id="lp-ch">{c.channelsTitle}</h2>
        <ul>
          {c.channels.map(([kind, name]) => {
            const soon = data && data.channels && data.channels[kind] === false;
            return <li key={name} className={soon ? 'soon' : ''}>{name}{soon && <span>{c.soon}</span>}</li>;
          })}
        </ul>
      </section>

      <section id="how" className="lp-section lp-how">
        <h2>{c.howTitle}</h2>
        <ol>
          {c.steps.map((st, i) => {
            const Scene = SCENES[i];
            return (
              <li key={st.title}>
                <div className="lp-step-text">
                  <span className="lp-step-n">{i + 1}</span>
                  <h3>{st.title}</h3>
                  <p>{st.body}</p>
                  <ul className="lp-points">{st.points.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
                <Scene c={c.sc} />
              </li>
            );
          })}
        </ol>
      </section>

      <section className="lp-compare" aria-labelledby="lp-cmp">
        <h2 id="lp-cmp">{c.compareTitle}</h2>
        <div className="lp-compare-grid">
          <div className="before"><h3>{c.before}</h3><ul>{c.beforeList.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div className="after"><h3>{c.after}</h3><ul>{c.afterList.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </div>
      </section>

      <section id="features" className="lp-section">
        <h2>{c.featuresTitle}</h2>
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

      <section id="faq" className="lp-section lp-faq">
        <h2>{c.faqTitle}</h2>
        {c.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>

      <section className="lp-close">
        <h2>{t('land.closeTitle')}</h2>
        <button type="button" className="lp-go" onClick={() => enter('register')}>{t('land.start')}</button>
        {data?.signup_mode !== 'approval' && <p className="lp-note">{t('land.noCard')}</p>}
      </section>

      <footer className="lp-foot">
        <span className="lp-foot-brand"><Logo size={22} /> © {new Date().getFullYear()}</span>
        <span className="lp-foot-links"><a href="/about">{t('land.about')}</a> · <a href="/contact">{t('land.contact')}</a> · <a href="/privacy">{t('land.privacy')}</a> · <a href="/terms">{t('land.terms')}</a> · <a href="/refund">{t('land.refund')}</a></span>
      </footer>
    </div>
  );
}
