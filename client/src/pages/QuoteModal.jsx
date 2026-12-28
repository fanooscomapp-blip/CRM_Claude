import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api.js';
import { t, money2, getLang } from '../lib/i18n.js';
import { pulseNow } from '../lib/pulse.js';
import { previewTotals, pick as pickText, quoteNo } from '../lib/quoteTemplate.js';
import QuoteDoc from './QuoteDoc.jsx';
import { printNamed } from '../lib/printNamed.js';
import { SendMaterials } from './LibraryPage.jsx';

const STATUSES = ['draft', 'sent', 'accepted', 'rejected'];
const num = (v) => Number(v) || 0;
// A unit is a word; a bare number in that box is a slip and is not kept.
const unitWord = (u) => { const v = (u || '').trim(); return v && !/^[\d.,\s]+$/.test(v) ? v : null; };
// A description box that is as tall as its text, so a long explanation stays readable while it is typed.
const grow = (el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } };
const blank = () => ({ product_id: '', description: '', quantity: 1, unit: '', unit_price: 0, discount_pct: 0, billing: 'recurring' });

export default function QuoteModal({ quote, can, onClose, onSaved }) {
  const isNew = !quote.id;
  const [q, setQ] = useState(null);
  const [company, setCompany] = useState(null);
  const [template, setTemplate] = useState(null);
  const [showing, setShowing] = useState(false);
  const [sendingMat, setSendingMat] = useState(false);
  const [sentAs, setSentAs] = useState(null); // the status the quote was last saved with
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [co, pr, tpl] = await Promise.all([api('/settings/company'), api('/products?active=1'), api('/settings/quote-template')]);
        setCompany(co); setProducts(pr); setTemplate(tpl);
        if (isNew) setQ({ lead_id: quote.lead_id, lang: getLang(), status: 'draft', issue_date: new Date().toISOString().slice(0, 10), valid_until: tpl?.opts?.valid_days ? new Date(Date.now() + tpl.opts.valid_days * 864e5).toISOString().slice(0, 10) : '', currency: co.currency, discount_pct: 0, tax_rate: co.tax_rate, notes: (getLang() === 'en' && co.quote_terms_en) || co.quote_terms || '', items: [blank()] });
        else { const saved = await api(`/quotes/${quote.id}`); setQ(saved); setSentAs(saved.status); }
      } catch (err) { setError(err.message); }
    })();
  }, []);

  if (!q || !company) return <div className="overlay top"><div className="card modal small">{error ? <div className="error">{error}</div> : t('app.loading')}<div className="actions"><button onClick={onClose}>{t('common.close')}</button></div></div></div>;

  const editable = can('leads.edit');
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value });
  const setItem = (i, patch) => setQ({ ...q, items: q.items.map((it, j) => (j === i ? { ...it, _total: undefined, ...patch } : it)) });
  const nameOf = (p, lang) => pickText(p, 'name', lang);
  // Choosing a product fills the line in the quote's language; the price, quantity and unit stay yours to set per client.
  const pick = (i, id) => { const p = products.find((x) => x.id === id); setItem(i, p ? { product_id: p.id, description: nameOf(p, q.lang), unit_price: p.unit_price, billing: p.billing } : { product_id: '' }); };
  // Switching the language renames the lines that still carry the product's own name; lines you reworded are left alone.
  // Switching the quote's language swaps what was filled in for it (product names, the default terms) and leaves
  // anything the person typed themselves.
  const termsIn = (l) => (l === 'en' && company.quote_terms_en) || company.quote_terms || '';
  const setLangTo = (lang) => setQ({ ...q, lang, notes: (q.notes || '') === termsIn(q.lang) ? termsIn(lang) : q.notes, items: q.items.map((it) => {
    const p = products.find((x) => x.id === it.product_id);
    return p && it.description === nameOf(p, q.lang) ? { ...it, description: nameOf(p, lang) } : it;
  }) });
  // A discount is typed as a percentage or as an amount; whichever is chosen is the one that counts.
  const amountMode = (x) => (x.disc_mode ? x.disc_mode === 'amount' : x.discount_amount != null);
  const calcItems = q.items.map((it) => (amountMode(it) ? { ...it, discount_pct: 0, discount_amount: num(it.discount_amount) } : { ...it, discount_amount: null }));
  const totals = previewTotals(calcItems, q.discount_pct, q.tax_rate, amountMode(q) ? num(q.discount_amount) : null);
  // Typing a line's total works the unit price out of it: what the line must cost before its own discount, shared over
  // the quantity. Four decimals, so that 1000 over 3 units still adds back to 1000.
  const setLineTotal = (i, text) => {
    const it = q.items[i]; const qty = num(it.quantity); const want = num(text);
    if (!qty) return setItem(i, { _total: text });
    const before = amountMode(it) ? want + num(it.discount_amount) : (num(it.discount_pct) < 100 ? want / (1 - num(it.discount_pct) / 100) : want);
    setItem(i, { _total: text, unit_price: Math.round((before / qty) * 10000) / 10000 });
  };
  const flip = (x) => (amountMode(x) ? { disc_mode: 'pct', discount_pct: 0, discount_amount: null } : { disc_mode: 'amount', discount_pct: 0, discount_amount: '' });
  const bothGroups = totals.groups.one_time.subtotal > 0 && totals.groups.recurring.subtotal > 0;
  // A draft shows product features as they are now (also for lines not saved yet); a sent quote shows the ones it was sent with.
  const ids = [...new Set(q.items.map((it) => it.product_id).filter(Boolean))];
  const docQ = { ...q, items: calcItems, discount_amount: amountMode(q) ? num(q.discount_amount) : null, product_features: sentAs && sentAs !== 'draft' ? q.product_features
    : ids.map((id) => products.find((x) => x.id === id)).filter((p) => p?.features?.length).map((p) => ({ product_id: p.id, name: p.name, name_en: p.name_en, features: p.features })) };

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true); setError('');
    const body = { status: q.status, lang: q.lang, issue_date: q.issue_date, valid_until: q.valid_until || null, currency: q.currency, discount_pct: amountMode(q) ? 0 : num(q.discount_pct), discount_amount: amountMode(q) ? num(q.discount_amount) : null, tax_rate: num(q.tax_rate), notes: q.notes || null,
      items: q.items.filter((it) => it.description.trim()).map((it) => ({ product_id: it.product_id || null, description: it.description, quantity: num(it.quantity), unit_price: num(it.unit_price), discount_pct: amountMode(it) ? 0 : num(it.discount_pct), discount_amount: amountMode(it) ? num(it.discount_amount) : null, billing: it.billing || 'recurring', unit: unitWord(it.unit) })) };
    try {
      if (isNew) await api('/quotes', { method: 'POST', body: { ...body, lead_id: q.lead_id } });
      else await api(`/quotes/${quote.id}`, { method: 'PATCH', body });
      onSaved();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  // Approval: ask the manager, or (for a manager above the author) decide. The quote is read again afterwards.
  const ap = q?.approval_state || 'not_needed';
  const blocked = !isNew && ap !== 'not_needed' && ap !== 'approved'; // cannot be sent or printed yet
  const approval = async (action) => {
    let note = null;
    if (action === 'reject') { note = window.prompt(t('ap.why')); if (!note) return; }
    try {
      setError('');
      await api(`/quotes/${quote.id}/approval`, { method: 'POST', body: { action, note } });
      const saved = await api(`/quotes/${quote.id}`); setQ(saved); pulseNow();
    } catch (err) { setError(err.message); }
  };
  // Saved as a PDF, the file is named after the quote and its client rather than after the app.
  const printQuote = () => printNamed(`${t('q.title')} ${quoteNo(q.seq, template, { ref: q.ref })} - ${q.company_name || q.contact_name || ''}`);
  const remove = async () => {
    if (!window.confirm(t('q.deleteConfirm'))) return;
    try { await api(`/quotes/${quote.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay top drawer-back">
      <form className="card modal quote-modal side-panel wide-panel" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('q.title')} {isNew ? '' : quoteNo(q.seq, template, { ref: q.ref })} {!isNew && <span className="muted">· {q.contact_name}</span>}</h2>
        {!isNew && ap !== 'not_needed' && (
          <div className={`ap-bar ${ap}`}>
            <div>
              <strong>{t(`ap.s.${ap}`)}</strong>
              <span>{ap === 'needed' ? `${t('ap.needHelp')}${q.approver_name ? ` (${q.approver_name})` : ''}`
                : ap === 'pending' ? `${t('ap.waiting')} ${q.approver_name || ''}`
                : ap === 'rejected' ? `${q.approval_by_name || ''}${q.approval_note ? `: ${q.approval_note}` : ''}`
                : `${q.approval_by_name || ''}`}</span>
            </div>
            {ap === 'pending' && q.can_approve && <><button type="button" className="primary" onClick={() => approval('approve')}>{t('ap.approve')}</button><button type="button" className="danger" onClick={() => approval('reject')}>{t('ap.reject')}</button></>}
            {(ap === 'needed' || ap === 'rejected') && editable && <button type="button" className="primary" onClick={() => approval('request')}>{t(ap === 'rejected' ? 'ap.askAgain' : 'ap.ask')}</button>}
          </div>
        )}
        <fieldset disabled={!editable}>
          <div className="row">
            <label>{t('team.status')}<select value={q.status} onChange={set('status')}>{STATUSES.map((s) => <option key={s} value={s} disabled={blocked && ['sent', 'accepted'].includes(s)}>{t(`q.status.${s}`)}</option>)}</select></label>
            <label>{t('q.issueDate')}<input type="date" dir="ltr" value={q.issue_date} onChange={set('issue_date')} required /></label>
            <label>{t('q.validUntil')}<input type="date" dir="ltr" value={q.valid_until || ''} onChange={set('valid_until')} /></label>
            <label className="narrow-field">{t('q.currency')}<input dir="ltr" value={q.currency} onChange={set('currency')} maxLength={8} required /></label>
            <label className="narrow-field">{t('q.lang')}<select value={q.lang || 'ar'} onChange={(e) => setLangTo(e.target.value)}><option value="ar">{t('q.lang.ar')}</option><option value="en">{t('q.lang.en')}</option></select></label>
          </div>
          {/* The unit is a word that names what is being counted (user, branch...), never a number. */}
          <datalist id="quote-units">{t('q.units').split(',').map((u) => <option key={u} value={u} />)}</datalist>
          <div className="table-wrap">
            <table className="items">
              <thead><tr><th>{t('q.item')}</th><th>{t('q.billing')}</th><th>{t('q.qty')}</th><th>{t('q.unit')}</th><th>{t('q.price')}</th><th>{t('q.discountLine')}</th><th>{t('q.lineTotal')}</th><th /></tr></thead>
              <tbody>
                {q.items.map((it, i) => (
                  <tr key={i}>
                    <td className="item-desc">
                      {products.length > 0 && (
                        <select value={it.product_id || ''} onChange={(e) => pick(i, e.target.value)} aria-label={t('q.pickProduct')}>
                          <option value="">{t('q.pickProduct')}</option>
                          {products.map((p) => <option key={p.id} value={p.id}>{nameOf(p, q.lang)}</option>)}
                        </select>
                      )}
                      <textarea className="item-text" rows={1} maxLength={2000} value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} ref={grow} onInput={(e) => grow(e.target)} placeholder={t('q.item')} required aria-label={t('q.item')} />
                    </td>
                    <td><select value={it.billing || 'recurring'} onChange={(e) => setItem(i, { billing: e.target.value })} aria-label={t('q.billing')}><option value="recurring">{t('q.recurring')}</option><option value="one_time">{t('q.one_time')}</option></select></td>
                    <td><input type="number" min="0.01" step="0.01" dir="ltr" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} aria-label={t('q.qty')} /></td>
                    <td><input list="quote-units" value={it.unit || ''} onChange={(e) => setItem(i, { unit: e.target.value })} placeholder={t('q.unitHint')} maxLength={40} aria-label={t('q.unit')} /></td>
                    <td><input type="number" min="0" step="any" dir="ltr" value={it.unit_price} onChange={(e) => setItem(i, { unit_price: e.target.value })} aria-label={t('q.price')} /></td>
                    <td>
                      <span className="disc-box">
                        {amountMode(it)
                          ? <input type="number" min="0" step="any" dir="ltr" value={it.discount_amount ?? ''} onChange={(e) => setItem(i, { discount_amount: e.target.value })} aria-label={t('q.discAmount')} />
                          : <input type="number" min="0" max="100" step="0.01" dir="ltr" value={it.discount_pct} onChange={(e) => setItem(i, { discount_pct: e.target.value })} aria-label={t('q.disc')} />}
                        <button type="button" className="disc-flip" onClick={() => setItem(i, flip(it))} title={t('q.discFlip')} aria-label={t('q.discFlip')}>{amountMode(it) ? q.currency : '%'}</button>
                      </span>
                    </td>
                    <td><input type="number" min="0" step="any" dir="ltr" className="line-total-in" value={it._total ?? totals.lines[i]} onChange={(e) => setLineTotal(i, e.target.value)} aria-label={t('q.lineTotal')} title={t('q.lineTotalHelp')} /></td>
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
              <div><label>{t('q.discountAll')}<span className="disc-box">
                {amountMode(q)
                  ? <input type="number" min="0" step="any" dir="ltr" value={q.discount_amount ?? ''} onChange={set('discount_amount')} aria-label={t('q.discAmount')} />
                  : <input type="number" min="0" max="100" step="0.01" dir="ltr" value={q.discount_pct} onChange={set('discount_pct')} aria-label={t('q.disc')} />}
                <button type="button" className="disc-flip" onClick={() => setQ({ ...q, ...flip(q) })} title={t('q.discFlip')} aria-label={t('q.discFlip')}>{amountMode(q) ? q.currency : '%'}</button>
              </span></label><b>-{money2(totals.discount)}</b></div>
              <div><label>{t('q.tax')}<input type="number" min="0" max="100" step="0.01" dir="ltr" value={q.tax_rate} onChange={set('tax_rate')} /></label><b>{money2(totals.tax)}</b></div>
              <div className="grand"><span>{bothGroups ? t('q.firstYear') : t('q.total')}</span><b>{money2(totals.total)} {q.currency}</b></div>
              {bothGroups && <div><span>{t('q.renewal')}</span><b>{money2(totals.groups.recurring.total)} {q.currency}</b></div>}
            </div>
          </div>
        </fieldset>
        <p className="muted">{t('q.acceptNote')}</p>
        {error && <div className="error">{error}</div>}
        <div className="actions">
          {editable && <button className="primary" disabled={busy}>{t('common.save')}</button>}
          <button type="button" disabled={isNew} title={isNew ? t('q.saveFirst') : ''} onClick={() => setShowing(true)}>{t('q.preview')}</button>
          <button type="button" disabled={isNew || blocked} title={isNew ? t('q.saveFirst') : blocked ? t('ap.printBlocked') : ''} onClick={printQuote}>{t('q.print')}</button>
          {!isNew && can('leads.edit') && <button type="button" onClick={() => setSendingMat(true)}>{t('lib.send')}</button>}
          <button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />
          {!isNew && editable && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
      {/* Rendered straight under <body> so that printing can hide the whole app and show only this sheet. */}
      {!isNew && createPortal(<div className="print-area"><QuoteDoc q={docQ} company={company} totals={totals} template={template} /></div>, document.body)}
      {sendingMat && <SendMaterials top leadId={q.lead_id} productIds={q.items.map((it) => it.product_id).filter(Boolean)} onClose={() => setSendingMat(false)} />}
      {showing && (
        <div className="overlay top">
          <div className="card modal large doc-preview" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-x" onClick={() => setShowing(false)} aria-label={t('common.close')}>✕</button>
            <QuoteDoc q={docQ} company={company} totals={totals} template={template} />
            <div className="actions"><button type="button" className="primary" onClick={printQuote}>{t('q.print')}</button><button type="button" onClick={() => setShowing(false)}>{t('common.close')}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
