import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api.js';
import { t, money2, getLang } from '../lib/i18n.js';

const STATUSES = ['draft', 'sent', 'accepted', 'rejected'];
const blank = () => ({ product_id: '', description: '', quantity: 1, unit_price: 0, discount_pct: 0 });
const num = (v) => Number(v) || 0;
// Preview only - the server recomputes and stores the real totals with the same rules (whole cents).
const preview = (items, discountPct, taxRate) => {
  const lines = items.map((it) => Math.round(Math.round(num(it.unit_price) * 100) * num(it.quantity) * (1 - num(it.discount_pct) / 100)));
  const subtotal = lines.reduce((a, b) => a + b, 0);
  const discount = Math.round(subtotal * num(discountPct) / 100);
  const tax = Math.round((subtotal - discount) * num(taxRate) / 100);
  return { lines: lines.map((c) => c / 100), subtotal: subtotal / 100, discount: discount / 100, tax: tax / 100, total: (subtotal - discount + tax) / 100 };
};

// The printable sheet. On screen it is hidden; when printing, it is the only thing shown.
function QuoteSheet({ q, company, totals }) {
  return (
    <div className="print-area" dir={getLang() === 'ar' ? 'rtl' : 'ltr'}>
      <header className="sheet-head">
        <div>
          <h1>{company.name}</h1>
          {company.address && <p>{company.address}</p>}
          <p dir="ltr">{[company.phone, company.email].filter(Boolean).join('  |  ')}</p>
          {company.tax_number && <p>{t('q.taxNumber')}: <span dir="ltr">{company.tax_number}</span></p>}
        </div>
        <div className="sheet-meta">
          <h2>{t('q.title')}</h2>
          <p>{t('q.number')}: <b>#{q.seq}</b></p>
          <p>{t('q.issueDate')}: <span dir="ltr">{q.issue_date}</span></p>
          {q.valid_until && <p>{t('q.validUntil')}: <span dir="ltr">{q.valid_until}</span></p>}
        </div>
      </header>
      <section className="sheet-to">
        <strong>{t('q.to')}:</strong> {q.contact_name}{q.company_name ? `, ${q.company_name}` : ''}
        {q.contact_phone && <> · <span dir="ltr">{q.contact_phone}</span></>}
      </section>
      <table className="sheet-table">
        <thead><tr><th>#</th><th>{t('q.item')}</th><th>{t('q.qty')}</th><th>{t('q.price')}</th><th>{t('q.disc')}</th><th>{t('q.lineTotal')}</th></tr></thead>
        <tbody>
          {q.items.map((it, i) => (
            <tr key={i}><td>{i + 1}</td><td>{it.description}</td><td>{num(it.quantity)}</td><td>{money2(it.unit_price)}</td>
              <td>{num(it.discount_pct) ? `${num(it.discount_pct)}%` : ''}</td><td>{money2(totals.lines[i])}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="sheet-totals">
        <div><span>{t('q.subtotal')}</span><b>{money2(totals.subtotal)}</b></div>
        {totals.discount > 0 && <div><span>{t('q.discountLine')} ({num(q.discount_pct)}%)</span><b>-{money2(totals.discount)}</b></div>}
        {totals.tax > 0 && <div><span>{t('q.taxLine')} ({num(q.tax_rate)}%)</span><b>{money2(totals.tax)}</b></div>}
        <div className="grand"><span>{t('q.total')}</span><b>{money2(totals.total)} {q.currency}</b></div>
      </div>
      {q.notes && <section className="sheet-notes"><strong>{t('q.notes')}</strong><p>{q.notes}</p></section>}
      {q.created_by_name && <p className="sheet-foot">{t('q.preparedBy')}: {q.created_by_name}</p>}
    </div>
  );
}

export default function QuoteModal({ quote, can, onClose, onSaved }) {
  const isNew = !quote.id;
  const [q, setQ] = useState(null);
  const [company, setCompany] = useState(null);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [co, pr] = await Promise.all([api('/settings/company'), api('/products?active=1')]);
        setCompany(co); setProducts(pr);
        if (isNew) setQ({ lead_id: quote.lead_id, status: 'draft', issue_date: new Date().toISOString().slice(0, 10), valid_until: '', currency: co.currency, discount_pct: 0, tax_rate: co.tax_rate, notes: co.quote_terms || '', items: [blank()] });
        else setQ(await api(`/quotes/${quote.id}`));
      } catch (err) { setError(err.message); }
    })();
  }, []);

  if (!q || !company) return <div className="overlay top"><div className="card modal small">{error ? <div className="error">{error}</div> : t('app.loading')}<div className="actions"><button onClick={onClose}>{t('common.close')}</button></div></div></div>;

  const editable = can('leads.edit');
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value });
  const setItem = (i, patch) => setQ({ ...q, items: q.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const pick = (i, id) => { const p = products.find((x) => x.id === id); setItem(i, p ? { product_id: p.id, description: p.name, unit_price: p.unit_price } : { product_id: '' }); };
  const totals = preview(q.items, q.discount_pct, q.tax_rate);

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true); setError('');
    const body = { status: q.status, issue_date: q.issue_date, valid_until: q.valid_until || null, currency: q.currency, discount_pct: num(q.discount_pct), tax_rate: num(q.tax_rate), notes: q.notes || null,
      items: q.items.filter((it) => it.description.trim()).map((it) => ({ product_id: it.product_id || null, description: it.description, quantity: num(it.quantity), unit_price: num(it.unit_price), discount_pct: num(it.discount_pct) })) };
    try {
      if (isNew) await api('/quotes', { method: 'POST', body: { ...body, lead_id: q.lead_id } });
      else await api(`/quotes/${quote.id}`, { method: 'PATCH', body });
      onSaved();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(t('q.deleteConfirm'))) return;
    try { await api(`/quotes/${quote.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay top" onClick={onClose}>
      <form className="card modal quote-modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>{t('q.title')} {isNew ? '' : `#${q.seq}`} {!isNew && <span className="muted">· {q.contact_name}</span>}</h2>
        <fieldset disabled={!editable}>
          <div className="row">
            <label>{t('team.status')}<select value={q.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s}>{t(`q.status.${s}`)}</option>)}</select></label>
            <label>{t('q.issueDate')}<input type="date" dir="ltr" value={q.issue_date} onChange={set('issue_date')} required /></label>
            <label>{t('q.validUntil')}<input type="date" dir="ltr" value={q.valid_until || ''} onChange={set('valid_until')} /></label>
            <label className="narrow-field">{t('q.currency')}<input dir="ltr" value={q.currency} onChange={set('currency')} maxLength={8} required /></label>
          </div>
          <div className="table-wrap">
            <table className="items">
              <thead><tr><th>{t('q.item')}</th><th>{t('q.qty')}</th><th>{t('q.price')}</th><th>{t('q.disc')}</th><th>{t('q.lineTotal')}</th><th /></tr></thead>
              <tbody>
                {q.items.map((it, i) => (
                  <tr key={i}>
                    <td className="item-desc">
                      {products.length > 0 && (
                        <select value={it.product_id || ''} onChange={(e) => pick(i, e.target.value)} aria-label={t('q.pickProduct')}>
                          <option value="">{t('q.pickProduct')}</option>
                          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      )}
                      <input value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder={t('q.item')} required aria-label={t('q.item')} />
                    </td>
                    <td><input type="number" min="0.01" step="0.01" dir="ltr" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} aria-label={t('q.qty')} /></td>
                    <td><input type="number" min="0" step="0.01" dir="ltr" value={it.unit_price} onChange={(e) => setItem(i, { unit_price: e.target.value })} aria-label={t('q.price')} /></td>
                    <td><input type="number" min="0" max="100" step="0.01" dir="ltr" value={it.discount_pct} onChange={(e) => setItem(i, { discount_pct: e.target.value })} aria-label={t('q.disc')} /></td>
                    <td className="num line-total">{money2(totals.lines[i])}</td>
                    <td>{q.items.length > 1 && <button type="button" className="danger" onClick={() => setQ({ ...q, items: q.items.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>✕</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={() => setQ({ ...q, items: [...q.items, blank()] })}>{t('q.addItem')}</button>
          <div className="quote-bottom">
            <label className="quote-notes">{t('q.notes')}<textarea rows="5" value={q.notes || ''} onChange={set('notes')} /></label>
            <div className="quote-sum">
              <div><span>{t('q.subtotal')}</span><b>{money2(totals.subtotal)}</b></div>
              <div><label>{t('q.discount')}<input type="number" min="0" max="100" step="0.01" dir="ltr" value={q.discount_pct} onChange={set('discount_pct')} /></label><b>-{money2(totals.discount)}</b></div>
              <div><label>{t('q.tax')}<input type="number" min="0" max="100" step="0.01" dir="ltr" value={q.tax_rate} onChange={set('tax_rate')} /></label><b>{money2(totals.tax)}</b></div>
              <div className="grand"><span>{t('q.total')}</span><b>{money2(totals.total)} {q.currency}</b></div>
            </div>
          </div>
        </fieldset>
        <p className="muted">{t('q.acceptNote')}</p>
        {error && <div className="error">{error}</div>}
        <div className="actions">
          {editable && <button className="primary" disabled={busy}>{t('common.save')}</button>}
          <button type="button" disabled={isNew} title={isNew ? t('q.saveFirst') : ''} onClick={() => window.print()}>{t('q.print')}</button>
          <button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />
          {!isNew && editable && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
      {/* Rendered straight under <body> so that printing can hide the whole app and show only this sheet. */}
      {!isNew && createPortal(<QuoteSheet q={q} company={company} totals={totals} />, document.body)}
    </div>
  );
}
