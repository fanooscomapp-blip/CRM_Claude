import { t, money2, getLang } from '../lib/i18n.js';
import { fillVars, quoteValues } from '../lib/quoteTemplate.js';

const num = (v) => Number(v) || 0;

// The priced part of a quote: always calculated by the system, never typed by hand.
function Financial({ q, totals }) {
  return (
    <>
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
    </>
  );
}

const Meta = ({ q }) => (
  <div className="sheet-meta">
    <h2>{t('q.title')}</h2>
    <p>{t('q.number')}: <b>#{q.seq}</b></p>
    <p>{t('q.issueDate')}: <span dir="ltr">{q.issue_date}</span></p>
    {q.valid_until && <p>{t('q.validUntil')}: <span dir="ltr">{q.valid_until}</span></p>}
  </div>
);
const To = ({ q }) => (
  <section className="sheet-to">
    <strong>{t('q.to')}:</strong> {q.contact_name}{q.company_name ? `, ${q.company_name}` : ''}
    {q.contact_phone && <> · <span dir="ltr">{q.contact_phone}</span></>}
  </section>
);

// A whole quote document. With no template sections it is the plain one-page quote;
// with a template it is the company's own sections in order, each starting a page when asked to.
export default function QuoteDoc({ q, company, totals, template }) {
  const sections = (template?.sections || []).filter((s) => s.enabled);
  const dir = getLang() === 'ar' ? 'rtl' : 'ltr';
  const style = { '--doc-accent': template?.accent || '#0E3A45' };
  if (!sections.length) {
    return (
      <div className="quote-doc" dir={dir} style={style}>
        <header className="sheet-head">
          <div>
            {template?.logo && <img className="doc-logo" src={template.logo} alt="" />}
            <h1>{company.name}</h1>
            {company.address && <p>{company.address}</p>}
            <p dir="ltr">{[company.phone, company.email].filter(Boolean).join('  |  ')}</p>
            {company.tax_number && <p>{t('q.taxNumber')}: <span dir="ltr">{company.tax_number}</span></p>}
          </div>
          <Meta q={q} />
        </header>
        <To q={q} />
        <Financial q={q} totals={totals} />
        {q.created_by_name && <p className="sheet-foot">{t('q.preparedBy')}: {q.created_by_name}</p>}
      </div>
    );
  }
  const values = quoteValues(q, company, totals, money2);
  return (
    <div className="quote-doc" dir={dir} style={style}>
      {sections.map((s, i) => (
        <section key={s.id} className={`doc-section${i > 0 && s.new_page ? ' page-break' : ''}${s.center ? ' doc-center' : ''}`}>
          {s.center ? (template.logo && <img className="doc-logo big" src={template.logo} alt="" />) : (
            <header className="doc-band">
              {template.logo && <img className="doc-logo" src={template.logo} alt="" />}
              <strong>{company.name}</strong><span className="doc-band-end">{s.title}</span>
            </header>
          )}
          {/* Cleaned by the server when the template was saved; placeholder values are escaped. */}
          {s.html && <div className="doc-html" dangerouslySetInnerHTML={{ __html: fillVars(s.html, values) }} />}
          {s.kind === 'financial' && <><div className="sheet-head slim"><To q={q} /><Meta q={q} /></div><Financial q={q} totals={totals} /></>}
        </section>
      ))}
    </div>
  );
}
