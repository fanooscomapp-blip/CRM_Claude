import { useEffect, useRef, useState } from 'react';
import { api, blobUrl } from '../lib/api.js';
import { t, getLang, dateTime } from '../lib/i18n.js';
import { priceFor, extraFor, COUNTRIES, guessCountry } from '../lib/countries.js';
import { receiptOf } from '../lib/receipt.js';

const day = (d) => new Date(d).toLocaleDateString(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
const amt = (v) => Number(v).toLocaleString('en', { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 });
const cycleWord = (c) => t(c === 'yearly' ? 'land.yearly' : 'land.monthly');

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

function Stepper({ value, onChange, min = 0, max = 500, label }) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="−">−</button>
      <input type="number" dir="ltr" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)))} aria-label={label} />
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="+">+</button>
    </span>
  );
}

// The breakdown of an amount: each line the server worked out, then the total.
export function Lines({ lines, amount, currency }) {
  const ar = getLang() === 'ar';
  const text = (l) => (l.k === 'plan' ? `${t('pay.l.plan')} ${ar ? l.name : l.name_en || l.name} · ${cycleWord(l.cycle)}`
    : l.k === 'extra_users' ? `${l.qty} × ${t('pay.l.extra')} (${amt(l.unit)})`
    : l.k === 'extra_numbers' ? `${l.qty} × ${t('pay.l.number')} (${amt(l.unit)})`
    : l.k === 'credit' ? `${t('pay.l.credit')} ${ar ? l.name : l.name_en || l.name}`
    : `${t('pay.l.prorate')} ${l.days} ${t('pay.l.of')} ${l.of} ${t('pay.l.days')}`);
  return (
    <table className="pay-lines">
      <tbody>
        {lines.map((l, i) => <tr key={i} className={l.amount < 0 ? 'less' : ''}><td>{text(l)}</td><td dir="ltr">{amt(l.amount)}</td></tr>)}
      </tbody>
      <tfoot><tr><td>{t('pay.total')}</td><td dir="ltr">{amt(amount)} {currency}</td></tr></tfoot>
    </table>
  );
}

// Choosing: the amount is asked from the server on every change, so what is shown is what will be ordered.
function Checkout({ ask, sellsExtra, replacing, onClose, onDone }) {
  const [users, setUsers] = useState(ask.users ?? 0);
  const [numbers, setNumbers] = useState(ask.numbers ?? 1); // extra WhatsApp numbers, when that is what is being bought
  const [q, setQ] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const body = ask.action === 'add_numbers' ? { action: 'add_numbers', numbers } : { ...ask, users: ask.action === 'add_users' || sellsExtra ? users : undefined };
  useEffect(() => {
    let live = true; setError('');
    api('/subscription/quote', { method: 'POST', body }).then((r) => { if (live) setQ(r); }).catch((e) => { if (live) { setQ(null); setError(e.message); } });
    return () => { live = false; };
  }, [users, numbers]);
  const order = async () => {
    setBusy(true);
    try { await api('/subscription/orders', { method: 'POST', body }); onDone(); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="overlay">
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{q ? t(`pay.kind.${q.kind}`) : t('pay.summary')}</h2>
        {(ask.action === 'add_users' || sellsExtra) && (!q || q.kind !== 'upgrade') && (
          <div className="pay-users"><span>{t(ask.action === 'add_users' ? 'pay.howMany' : 'pay.extraUsers')}</span><Stepper value={users} onChange={setUsers} min={ask.action === 'add_users' ? 1 : 0} label={t('pay.extraUsers')} /></div>
        )}
        {ask.action === 'add_numbers' && (
          <div className="pay-users"><span>{t('pay.howManyNumbers')}</span><Stepper value={numbers} onChange={setNumbers} min={1} max={20} label={t('pay.howManyNumbers')} /></div>
        )}
        {q && <Lines lines={q.lines} amount={q.amount} currency={q.currency} />}
        {q && <p className="muted">{t(`pay.note.${q.kind}`)}</p>}
        {!q && !error && <p className="muted">{t('app.loading')}</p>}
        {error && <p className="error">{error}</p>}
        {replacing && q && <p className="muted">{t('pay.replaces')}</p>}
        <div className="actions">
          <button type="button" className="primary" disabled={!q || busy} onClick={order}>{t('pay.confirm')}</button>
          <button type="button" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}

// The open order: what to pay, where, and sending the receipt.
function OrderCard({ o, methods, onChanged }) {
  const ar = getLang() === 'ar';
  const [ref, setRef] = useState('');
  const [method, setMethod] = useState(0);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const proof = file ? await receiptOf(file).catch((err) => { throw new Error(t(err.message === 'big' ? 'pay.fileBig' : 'pay.fileType')); }) : null;
      const m = methods[method];
      await api(`/subscription/orders/${o.id}/submit`, { method: 'POST', body: { payment_ref: ref || null, payment_method: m ? (ar ? m.title : m.title_en || m.title) : null, proof } });
      onChanged();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const cancel = () => api(`/subscription/orders/${o.id}/cancel`, { method: 'POST' }).then(onChanged).catch((e) => setError(e.message));
  const view = () => blobUrl(`/subscription/orders/${o.id}/proof`).then((u) => window.open(u, '_blank', 'noopener')).catch((e) => setError(e.message));
  const waiting = o.status === 'submitted';
  return (
    <section className={`card pay-order ${waiting ? 'waiting' : ''}`}>
      <div className="subs-head">
        <h2>{t(`pay.kind.${o.kind}`)}</h2>
        <span className={`badge ${waiting ? 'pending' : 'active'}`}>{t(waiting ? 'pay.st.submitted' : 'pay.st.awaiting')}</span>
      </div>
      <Lines lines={o.lines} amount={o.amount} currency={o.currency} />
      {waiting ? (
        <>
          <p className="ok-note">{t('pay.reviewing')}</p>
          <p className="muted">{t('pay.ref')}: <b dir="ltr">{o.ref}</b>{o.payment_ref && <> · {t('pay.transferNo')}: <span dir="ltr">{o.payment_ref}</span></>}
            {o.has_proof && <> · <button type="button" className="link" onClick={view}>{t('pay.viewReceipt')}</button></>}</p>
        </>
      ) : (
        <>
          <div className="pay-steps">
            <div>
              <h3>{t('pay.step1')}</h3>
              <p className="pay-ref">{t('pay.writeRef')} <b dir="ltr">{o.ref}</b></p>
              {methods.length === 0 && <p className="muted">{t('pay.noMethods')}</p>}
              {methods.map((m, i) => (
                <div key={i} className="pay-method"><strong>{ar ? m.title : m.title_en || m.title}</strong><pre dir="auto">{ar ? m.details : m.details_en || m.details}</pre></div>
              ))}
              <p className="muted">{t('pay.holds')} {dateTime(o.expires_at)}</p>
            </div>
            <form onSubmit={send}>
              <h3>{t('pay.step2')}</h3>
              {methods.length > 1 && (
                <label>{t('pay.paidBy')}
                  <select value={method} onChange={(e) => setMethod(Number(e.target.value))}>{methods.map((m, i) => <option key={i} value={i}>{ar ? m.title : m.title_en || m.title}</option>)}</select>
                </label>
              )}
              <label>{t('pay.transferNo')}<input dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} /></label>
              <input ref={input} type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files[0] || null)} />
              <button type="button" className="pay-file" onClick={() => input.current.click()}>{file ? file.name : t('pay.attach')}</button>
              {error && <p className="error">{error}</p>}
              <div className="actions">
                <button className="primary" disabled={busy || (!file && !ref.trim())}>{t('pay.sent')}</button>
                <button type="button" className="link" onClick={cancel}>{t('pay.cancel')}</button>
              </div>
            </form>
          </div>
        </>
      )}
      {waiting && error && <p className="error">{error}</p>}
    </section>
  );
}

// The company's own subscription: where it stands, what it uses, and paying for a plan, a renewal, an upgrade
// or more users. There is no online payment: the amount is transferred and the platform team confirms it.
export default function SubscriptionPanel() {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [yearly, setYearly] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const [more, setMore] = useState(1);
  const top = useRef(null);
  const [pick, setPick] = useState(() => { const g = guessCountry(); return g === 'OTHER' ? 'EG' : g; }); // the country, for a company that has none saved
  const load = () => api('/subscription').then((r) => { setS(r); return r; }).catch((e) => setError(e.message));
  useEffect(() => { load().then((r) => { if (r?.billing_cycle === 'yearly') setYearly(true); }); }, []);
  if (!s) return <section className="card">{error ? <p className="error">{error}</p> : <p className="muted">{t('app.loading')}</p>}</section>;

  const ar = getLang() === 'ar';
  const nameOf = (p) => (ar ? p.name : p.name_en || p.name);
  const status = s.expired ? ['suspended', t('subs.ended')]
    : s.paid_until ? ['active', `${t('subs.paidUntil')} ${day(s.paid_until)}`]
    : s.trial_ends_at ? ['pending', `${t('subs.trialUntil')} ${day(s.trial_ends_at)} (${daysLeft(s.trial_ends_at)} ${t('sub.days')})`]
    : ['active', t('subs.open')];
  const reviewing = s.order?.status === 'submitted';
  const canOrder = s.can_request && !reviewing;
  const myExtra = s.plan && s.paid_active ? extraFor(s.plan, s.country, s.billing_cycle === 'yearly') : null;
  const myPrice = s.plan ? priceFor(s.plan, s.country) : null;
  // One more WhatsApp number: only inside a paid period, and only where the plan has a price for it.
  const myNumber = s.plan && s.paid_active && myPrice ? (s.billing_cycle === 'yearly' ? myPrice.extra_number_yearly : myPrice.extra_number_monthly) ?? null : null;
  const hasWa = !s.plan || s.plan.features?.whatsapp === true;
  const done = () => { setCheckout(null); load().then(() => top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };

  return (
    <>
      <div ref={top} />
      {s.order && <OrderCard key={s.order.id + s.order.status} o={s.order} methods={s.methods} onChanged={load} />}

      <section className="card">
        <h2>{t('subs.title')}</h2>
        <p className="subs-now"><strong>{s.plan ? nameOf(s.plan) : t('subs.noPlan')}</strong> <span className={`badge ${status[0]}`}>{status[1]}</span>
          {s.paid_active && s.billing_cycle && <span className="muted">{cycleWord(s.billing_cycle)}</span>}</p>
        <Meter label={t('subs.users')} used={s.usage.users} max={s.user_limit} />
        <Meter label={t('subs.leads')} used={s.usage.leads} max={s.plan?.max_leads} />
        {s.extra_users > 0 && <p className="muted">{t('pay.includes')} {s.plan?.max_users} {t('pay.planUsers')} + {s.extra_users} {t('pay.extraWord')}</p>}
        {myExtra != null && (
          <div className="pay-add">
            <div><strong>{t('pay.addUsers')}</strong><span className="muted">{amt(myExtra)} {myPrice.currency} / {t('land.perUser')} / {s.billing_cycle === 'yearly' ? t('land.year') : t('land.month')} · {t('pay.addHelp')}</span></div>
            {canOrder && <><Stepper value={more} onChange={setMore} min={1} label={t('pay.howMany')} /><button type="button" className="primary" onClick={() => setCheckout({ ask: { action: 'add_users', users: more } })}>{t('pay.seeAmount')}</button></>}
          </div>
        )}
        {hasWa && (s.number_limit > 1 || s.usage.numbers > 1 || myNumber != null) && <Meter label={t('pay.numbers')} used={s.usage.numbers} max={s.number_limit} />}
        {hasWa && s.extra_numbers > 0 && <p className="muted">{t('pay.includes')} {s.plan?.wa_numbers ?? 1} {t('pay.planNumbers')} + {s.extra_numbers} {t('pay.extraWord')}</p>}
        {hasWa && myNumber != null && (
          <div className="pay-add">
            <div><strong>{t('pay.addNumber')}</strong><span className="muted">{amt(myNumber)} {myPrice.currency} / {t('pay.numberEach')} / {s.billing_cycle === 'yearly' ? t('land.year') : t('land.month')} · {t('pay.addHelp')}</span></div>
            {canOrder && <button type="button" className="primary" onClick={() => setCheckout({ ask: { action: 'add_numbers', numbers: 1 } })}>{t('pay.seeAmount')}</button>}
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      {!s.country && s.can_request && (
        <section className="card pay-country">
          <div><strong>{t('pay.country')}</strong><span className="muted">{t('pay.countryHelp')}</span></div>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t('land.country')}>
            {COUNTRIES.filter((c) => c.code !== 'OTHER').map((c) => <option key={c.code} value={c.code}>{ar ? c.ar : c.en}</option>)}
          </select>
          <button type="button" className="primary" onClick={() => api('/subscription/country', { method: 'POST', body: { country: pick } }).then(load).catch((e) => setError(e.message))}>{t('common.save')}</button>
        </section>
      )}

      {s.plans.length > 0 && (
        <section className="card">
          <div className="subs-head">
            <h2>{t('subs.plans')}</h2>
            <div className="seg" role="group" aria-label={t('land.billing')}>
              <button type="button" className={yearly ? '' : 'active'} aria-pressed={!yearly} onClick={() => setYearly(false)}>{t('land.monthly')}</button>
              <button type="button" className={yearly ? 'active' : ''} aria-pressed={yearly} onClick={() => setYearly(true)}>{t('land.yearly')}</button>
            </div>
          </div>
          <p className="muted">{t('pay.how')}</p>
          <ul className="subs-plans">
            {s.plans.map((p) => {
              const price = priceFor(p, s.country);
              const value = price && (yearly ? price.yearly : price.monthly);
              const extra = extraFor(p, s.country, yearly);
              const current = s.plan?.id === p.id;
              const label = !s.paid_active ? 'subs.subscribe' : current ? 'subs.renew' : 'pay.change';
              return (
                <li key={p.id} className={current ? 'current' : ''}>
                  <h3>{nameOf(p)}{current && <span className="badge active">{t('subs.current')}</span>}</h3>
                  <p className="subs-price">{value == null ? t('land.contact') : <><b dir="ltr">{Number(value).toLocaleString('en')}</b> <span>{price.currency} / {p.price_model === 'per_user' ? `${t('land.perUser')} / ` : ''}{yearly ? t('land.year') : t('land.month')}</span></>}</p>
                  <ul className="lp-points">
                    <li>{p.max_users ? `${t('land.upTo')} ${p.max_users} ${t('land.users')}` : t('land.unlimitedUsers')}</li>
                    {extra != null && <li>{t('pay.extraEach')} {amt(extra)} {price.currency}</li>}
                    <li>{p.max_leads ? `${t('land.upTo')} ${Number(p.max_leads).toLocaleString('en')} ${t('land.leads')}` : t('land.unlimitedLeads')}</li>
                    <li className={p.features?.whatsapp ? '' : 'no'}>{t('land.p.whatsapp')}</li>
                    <li className={p.features?.meta ? '' : 'no'}>{t('land.p.meta')}</li>
                    <li className={p.features?.ai ? '' : 'no'}>{t('land.p.ai')}</li>
                  </ul>
                  {canOrder && value != null && (
                    <button type="button" className={current && s.paid_active ? '' : 'primary'}
                      onClick={() => setCheckout({ sellsExtra: extra != null, ask: { action: 'plan', plan_id: p.id, cycle: yearly ? 'yearly' : 'monthly', users: current && s.paid_active ? s.extra_users : 0 } })}>{t(label)}</button>
                  )}
                </li>
              );
            })}
          </ul>
          {reviewing && <p className="muted">{t('pay.waitFirst')}</p>}
        </section>
      )}

      {s.orders.length > 0 && (
        <section className="card">
          <h2>{t('pay.history')}</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('pay.ref')}</th><th>{t('pay.what')}</th><th>{t('pay.amount')}</th><th>{t('team.status')}</th><th>{t('pay.when')}</th></tr></thead>
              <tbody>
                {s.orders.map((o) => (
                  <tr key={o.id}>
                    <td dir="ltr" className="num">{o.ref}</td>
                    <td>{t(`pay.kind.${o.kind}`)}{o.plan_name ? ` · ${o.plan_name}` : ''}</td>
                    <td dir="ltr" className="num">{amt(o.amount)} {o.currency}</td>
                    <td><span className={`badge ${o.status === 'paid' ? 'active' : 'suspended'}`}>{t(`pay.st.${o.status}`)}</span>{o.note && <div className="muted">{o.note}</div>}</td>
                    <td>{o.decided_at ? day(o.decided_at) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {checkout && <Checkout {...checkout} replacing={Boolean(s.order)} onClose={() => setCheckout(null)} onDone={done} />}
    </>
  );
}
