import { tl, money2, getLang } from '../lib/i18n.js';
import { fillVars, quoteValues, pick } from '../lib/quoteTemplate.js';

const num = (v) => Number(v) || 0;

function ItemsTable({ q, totals, rows, T }) {
  return (
    <table className="sheet-table">
      <thead><tr><th>#</th><th>{T('q.item')}</th><th>{T('q.qty')}</th><th>{T('q.price')}</th><th>{T('q.disc')}</th><th>{T('q.lineTotal')}</th></tr></thead>
      <tbody>
        {rows.map((i, n) => {
          const it = q.items[i];
          return (
            <tr key={i}><td>{n + 1}</td><td>{it.description}</td><td>{num(it.quantity)}{it.unit && !/^[\d.,\s]+$/.test(it.unit) ? ` ${it.unit}` : ''}</td><td>{money2(it.unit_price)}</td>
              <td>{num(it.discount_pct) ? `${num(it.discount_pct)}%` : ''}</td><td>{money2(totals.lines[i])}</td></tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The priced part of a quote: always calculated by the system, never typed by hand.
// With both one-time fees and a yearly subscription it shows a table for each and a first-year / renewal summary;
// with only one kind it is a single table, so a quote without one-time fees shows no one-time table at all.
function Financial({ q, totals, T }) {
  const rows = { one_time: [], recurring: [] };
  q.items.forEach((it, i) => rows[it.billing === 'one_time' ? 'one_time' : 'recurring'].push(i));
  const both = rows.one_time.length > 0 && rows.recurring.length > 0;
  const g = totals.groups;
  return (
    <>
      {both ? ['one_time', 'recurring'].map((k) => (
        <div key={k}>
          <h3 className="doc-group">{T(`q.group.${k}`)}</h3>
          <ItemsTable q={q} totals={totals} rows={rows[k]} T={T} />
        </div>
      )) : <ItemsTable q={q} totals={totals} rows={q.items.map((_, i) => i)} T={T} />}
      {both && g ? (
        <table className="doc-summary">
          <thead><tr><th>{T('q.summary')}</th><th>{T('q.firstYear')}</th><th>{T('q.renewal')}</th></tr></thead>
          <tbody>
            <tr><td>{T('q.group.one_time')}</td><td>{money2(g.one_time.subtotal)}</td><td>—</td></tr>
            <tr><td>{T('q.group.recurring')}</td><td>{money2(g.recurring.subtotal)}</td><td>{money2(g.recurring.subtotal)}</td></tr>
            {totals.discount > 0 && <tr><td>{T('q.discountLine')} ({num(q.discount_pct)}%)</td><td>-{money2(totals.discount)}</td><td>-{money2(g.recurring.discount)}</td></tr>}
            {totals.tax > 0 && <tr><td>{T('q.taxLine')} ({num(q.tax_rate)}%)</td><td>{money2(totals.tax)}</td><td>{money2(g.recurring.tax)}</td></tr>}
            <tr className="grand-row"><td>{T('q.total')} ({q.currency})</td><td>{money2(totals.total)}</td><td>{money2(g.recurring.total)}</td></tr>
          </tbody>
        </table>
      ) : (
        <div className="sheet-totals">
          <div><span>{T('q.subtotal')}</span><b>{money2(totals.subtotal)}</b></div>
          {totals.discount > 0 && <div><span>{T('q.discountLine')} ({num(q.discount_pct)}%)</span><b>-{money2(totals.discount)}</b></div>}
          {totals.tax > 0 && <div><span>{T('q.taxLine')} ({num(q.tax_rate)}%)</span><b>{money2(totals.tax)}</b></div>}
          <div className="grand"><span>{T('q.total')}</span><b>{money2(totals.total)} {q.currency}</b></div>
        </div>
      )}
      {q.notes && <section className="sheet-notes"><strong>{T('q.notes')}</strong><p>{q.notes}</p></section>}
    </>
  );
}

// What each product on the quote includes, in the quote's language.
function ProductFeatures({ q, lang, T }) {
  const list = (q.product_features || []).filter((p) => p.features?.length);
  return list.map((p) => (
    <div key={p.product_id} className="doc-pf">
      <h3 className="doc-group">{T('q.featuresOf')} {pick(p, 'name', lang)}</h3>
      <table>
        <thead><tr><th style={{ width: '8%' }}>#</th><th style={{ width: '32%' }}>{T('q.feature')}</th><th>{T('q.featureDesc')}</th></tr></thead>
        <tbody>{p.features.map((f, i) => <tr key={i}><td>{i + 1}</td><td>{pick(f, 'name', lang)}</td><td>{pick(f, 'description', lang)}</td></tr>)}</tbody>
      </table>
    </div>
  ));
}

const Meta = ({ q, T }) => (
  <div className="sheet-meta">
    <h2>{T('q.title')}</h2>
    <p>{T('q.number')}: <b>#{q.seq}</b></p>
    <p>{T('q.issueDate')}: <span dir="ltr">{q.issue_date}</span></p>
    {q.valid_until && <p>{T('q.validUntil')}: <span dir="ltr">{q.valid_until}</span></p>}
  </div>
);
const To = ({ q, T }) => (
  <section className="sheet-to">
    <strong>{T('q.to')}:</strong> <bdi>{q.contact_name}</bdi>{q.company_name && <>, <bdi>{q.company_name}</bdi></>}
    {q.contact_phone && <> · <span dir="ltr">{q.contact_phone}</span></>}
  </section>
);

// A whole quote document, in the quote's own language whatever the screen language is. With no template sections it is
// the plain one-page quote; with a template it is the company's sections in order, each starting a page when asked to.
export default function QuoteDoc({ q, company, totals, template }) {
  const lang = q.lang || getLang();
  const T = tl(lang);
  const sections = (template?.sections || []).filter((s) => s.enabled);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const style = { '--doc-accent': template?.accent || '#0E3A45' };
  if (!sections.length) {
    return (
      <div className="quote-doc" dir={dir} lang={lang} style={style}>
        <header className="sheet-head">
          <div>
            {template?.logo && <img className="doc-logo" src={template.logo} alt="" />}
            <h1>{company.name}</h1>
            {company.address && <p>{company.address}</p>}
            <p dir="ltr">{[company.phone, company.email].filter(Boolean).join('  |  ')}</p>
            {company.tax_number && <p>{T('q.taxNumber')}: <span dir="ltr">{company.tax_number}</span></p>}
          </div>
          <Meta q={q} T={T} />
        </header>
        <To q={q} T={T} />
        <Financial q={q} totals={totals} T={T} />
        <ProductFeatures q={q} lang={lang} T={T} />
        {q.created_by_name && <p className="sheet-foot">{T('q.preparedBy')}: {q.created_by_name}</p>}
      </div>
    );
  }
  const values = quoteValues(q, company, totals, money2);
  // A template saved before product features existed has no place for them: they go just above the prices.
  const placed = (template.sections || []).some((s) => s.kind === 'product_features');
  return (
    <div className="quote-doc" dir={dir} lang={lang} style={style}>
      {sections.map((s, i) => {
        const html = pick(s, 'html', lang);
        return (
          <section key={s.id} className={`doc-section${i > 0 && s.new_page ? ' page-break' : ''}${s.center ? ' doc-center' : ''}`}>
            {s.center ? (template.logo && <img className="doc-logo big" src={template.logo} alt="" />) : (
              <header className="doc-band">
                {template.logo && <img className="doc-logo" src={template.logo} alt="" />}
                <strong>{company.name}</strong><span className="doc-band-end">{pick(s, 'title', lang)}</span>
              </header>
            )}
            {/* Cleaned by the server when the template was saved; placeholder values are escaped. */}
            {html && <div className="doc-html" dangerouslySetInnerHTML={{ __html: fillVars(html, values) }} />}
            {s.kind === 'product_features' && <ProductFeatures q={q} lang={lang} T={T} />}
            {s.kind === 'financial' && (
              <>
                {!placed && <ProductFeatures q={q} lang={lang} T={T} />}
                <div className="sheet-head slim"><To q={q} T={T} /><Meta q={q} T={T} /></div>
                <Financial q={q} totals={totals} T={T} />
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
