import { tl, money2, getLang } from '../lib/i18n.js';
import { fillVars, quoteValues, pick, optsOf, quoteNo } from '../lib/quoteTemplate.js';

const num = (v) => Number(v) || 0;

// The items table. The company chooses which columns show and may give each its own heading; with a billing period
// set, a subscription line's price reads "1,000 / year" while a one-time fee stays a plain amount.
function ItemsTable({ q, totals, rows, T, o, lang }) {
  const head = (k, key) => pick(o.labels, k, lang) || T(key);
  const per = o.period === 'none' ? '' : ` / ${T(`q.per.${o.period}`)}`;
  const anyDisc = o.cols.disc && q.items.some((it) => num(it.discount_pct) || num(it.discount_amount));
  // A discount prints the way it was given: an amount as an amount, a percentage as a percentage.
  const discOf = (it) => (it.discount_amount != null && num(it.discount_amount) ? money2(it.discount_amount) : num(it.discount_pct) ? `${num(it.discount_pct)}%` : '');
  return (
    <table className="sheet-table">
      <thead><tr>
        {o.cols.num && <th>#</th>}<th>{head('item', 'q.item')}</th>{o.cols.qty && <th>{head('qty', 'q.qty')}</th>}{o.cols.price && <th>{head('price', 'q.price')}</th>}
        {anyDisc && <th>{head('disc', 'q.disc')}</th>}{o.cols.total && <th>{head('total', 'q.lineTotal')}</th>}
      </tr></thead>
      <tbody>
        {rows.map((i, n) => {
          const it = q.items[i];
          return (
            <tr key={i}>{o.cols.num && <td>{n + 1}</td>}<td className="qd-item-desc">{it.description}</td>
              {o.cols.qty && <td>{num(it.quantity)}{it.unit && !/^[\d.,\s]+$/.test(it.unit) ? ` ${it.unit}` : ''}</td>}
              {o.cols.price && <td>{money2(it.unit_price)}{it.billing !== 'one_time' && per}</td>}
              {anyDisc && <td>{discOf(it)}</td>}{o.cols.total && <td>{money2(totals.lines[i])}{it.billing !== 'one_time' && per}</td>}</tr>
          );
        })}
      </tbody>
    </table>
  );
}
// The priced part of a quote: always calculated by the system, never typed by hand.
// With both one-time fees and a yearly subscription it shows a table for each and a first-year / renewal summary;
// with only one kind it is a single table, so a quote without one-time fees shows no one-time table at all.
function Financial({ q, totals, T, o, lang }) {
  // The discount on the whole quote says its percentage only when it was given as one.
  const allDisc = q.discount_amount != null && num(q.discount_amount) ? '' : ` (${num(q.discount_pct)}%)`;
  const rows = { one_time: [], recurring: [] };
  q.items.forEach((it, i) => rows[it.billing === 'one_time' ? 'one_time' : 'recurring'].push(i));
  const both = rows.one_time.length > 0 && rows.recurring.length > 0;
  const g = totals.groups;
  return (
    <>
      {both ? ['one_time', 'recurring'].map((k) => (
        <div key={k}>
          <h3 className="doc-group">{T(`q.group.${k}`)}</h3>
          <ItemsTable q={q} totals={totals} rows={rows[k]} T={T} o={o} lang={lang} />
        </div>
      )) : <ItemsTable q={q} totals={totals} rows={q.items.map((_, i) => i)} T={T} o={o} lang={lang} />}
      {both && g ? (
        <table className="doc-summary">
          <thead><tr><th>{T('q.summary')}</th><th>{T('q.firstYear')}</th><th>{T('q.renewal')}</th></tr></thead>
          <tbody>
            <tr><td>{T('q.group.one_time')}</td><td>{money2(g.one_time.subtotal)}</td><td>—</td></tr>
            <tr><td>{T('q.group.recurring')}</td><td>{money2(g.recurring.subtotal)}</td><td>{money2(g.recurring.subtotal)}</td></tr>
            {totals.discount > 0 && <tr><td>{T('q.discountLine')}{allDisc}</td><td>-{money2(totals.discount)}</td><td>-{money2(g.recurring.discount)}</td></tr>}
            {totals.tax > 0 && <tr><td>{T('q.taxLine')} ({num(q.tax_rate)}%)</td><td>{money2(totals.tax)}</td><td>{money2(g.recurring.tax)}</td></tr>}
            <tr className="grand-row"><td>{T('q.total')} ({q.currency})</td><td>{money2(totals.total)}</td><td>{money2(g.recurring.total)}</td></tr>
          </tbody>
        </table>
      ) : (
        <div className="sheet-totals">
          <div><span>{T('q.subtotal')}</span><b>{money2(totals.subtotal)}</b></div>
          {totals.discount > 0 && <div><span>{T('q.discountLine')}{allDisc}</span><b>-{money2(totals.discount)}</b></div>}
          {totals.tax > 0 && <div><span>{T('q.taxLine')} ({num(q.tax_rate)}%)</span><b>{money2(totals.tax)}</b></div>}
          <div className="grand"><span>{T('q.total')}</span><b>{money2(totals.total)} {q.currency}</b></div>
        </div>
      )}
      {o.show.notes && q.notes && <section className="sheet-notes"><strong>{T('q.notes')}</strong><p>{q.notes}</p></section>}
      {o.signature !== 'none' && (
        <div className="doc-sign">
          {o.signature === 'image' && o.signature_img ? <img src={o.signature_img} alt="" /> : <span className="doc-sign-line" />}
          <strong>{pick(o, 'signature_name', lang) || T('q.signature')}</strong>
        </div>
      )}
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

const Meta = ({ q, T, o, lang, template }) => (
  <div className="sheet-meta">
    <h2>{pick(o, 'title', lang) || T('q.title')}</h2>
    <p>{T('q.number')}: <b dir="ltr">{quoteNo(q.seq, template, { ref: q.ref, code: q.created_by_code, year: q.issue_date?.slice(0, 4) })}</b></p>
    <p>{T('q.issueDate')}: <span dir="ltr">{q.issue_date}</span></p>
    {o.show.validity && q.valid_until && <p>{T('q.validUntil')}: <span dir="ltr">{q.valid_until}</span></p>}
  </div>
);
const To = ({ q, T, o }) => (
  <section className="sheet-to">
    <strong>{T('q.to')}:</strong> <bdi>{q.contact_name}</bdi>{q.company_name && <>, <bdi>{q.company_name}</bdi></>}
    {o.show.client_phone && q.contact_phone && <> · <span dir="ltr">{q.contact_phone}</span></>}
    {o.show.client_email && q.contact_email && <> · <span dir="ltr">{q.contact_email}</span></>}
  </section>
);
// The company's own contact lines; each one shows only when it is filled in and switched on.
const CompanyLines = ({ company, T, o }) => {
  const contact = [o.show.phone && company.phone, o.show.email && company.email].filter(Boolean);
  return (
    <>
      {o.show.address && company.address && <p>{company.address}</p>}
      {contact.length > 0 && <p dir="ltr">{contact.join('  |  ')}</p>}
      {o.show.tax_number && company.tax_number && <p>{T('q.taxNumber')}: <span dir="ltr">{company.tax_number}</span></p>}
    </>
  );
};

// A whole quote document, in the quote's own language whatever the screen language is. With no template sections it is
// the plain one-page quote; with a template it is the company's sections in order, each starting a page when asked to.
// What prints at the bottom of every page: the company's contact line (when the company chose the footer for it)
// and its own fixed footer text. Null when there is nothing to show.
export function footOf(company, o, lang, T) {
  const contact = o.contact_place === 'footer'
    ? [o.show.address && company.address, o.show.phone && company.phone, o.show.email && company.email, o.show.tax_number && company.tax_number && `${T('q.taxNumber')}: ${company.tax_number}`].filter(Boolean)
    : [];
  const text = pick(o, 'footer', lang);
  if (!contact.length && !text) return null;
  return (
    <>
      {contact.length > 0 && <p className="pf-contact">{contact.map((x, i) => <span key={i}><bdi>{x}</bdi></span>)}</p>}
      {text && <p className="pf-text">{text}</p>}
    </>
  );
}

// One part of the document as a table, so that when it runs over several printed pages its header repeats at the
// top of each and room is kept at the bottom of each for the page footer.
export function Page({ head, foot, children }) {
  return (
    <table className="doc-page">
      {head && <thead><tr><td>{head}</td></tr></thead>}
      <tbody><tr><td>{children}</td></tr></tbody>
      {foot && <tfoot><tr><td><div className="doc-foot-space" /><div className="doc-pagefoot">{foot}</div></td></tr></tfoot>}
    </table>
  );
}

// The whole document below any cover, as one table whose header and footer rows are empty space that repeats on
// every printed page. That space stands in for the paper's margins, which are set to zero so the browser has no
// room to print its own date, page title and address around the document.
export function Sheet({ foot, children }) {
  return (
    <table className={foot ? 'doc-sheet has-foot' : 'doc-sheet'}>
      <thead><tr><td><div className="doc-edge" /></td></tr></thead>
      <tbody><tr><td>{children}</td></tr></tbody>
      <tfoot><tr><td><div className="doc-edge bottom" /></td></tr></tfoot>
    </table>
  );
}

// A designed first page: who the offer is from, what it is, who it is for, and its number and dates.
function Cover({ q, company, template, o, lang, T }) {
  const meta = [
    [T('q.number'), quoteNo(q.seq, template, { ref: q.ref, code: q.created_by_code, year: q.issue_date?.slice(0, 4) })],
    [T('q.issueDate'), q.issue_date],
    o.show.validity && q.valid_until ? [T('q.validUntil'), q.valid_until] : null,
    o.show.prepared_by && q.created_by_name ? [T('q.preparedBy'), q.created_by_name] : null,
  ].filter((x) => x && x[1]);
  const contact = [o.show.address && company.address, o.show.phone && company.phone, o.show.email && company.email].filter(Boolean);
  const client = q.company_name || q.contact_name;
  const logo = template?.logo ? <img className="cv-logo" src={template.logo} alt="" /> : null;
  const title = <h1 className="cv-title">{pick(o, 'title', lang) || T('q.title')}</h1>;
  const sub = pick(o, 'cover_sub', lang) ? <p className="cv-sub">{pick(o, 'cover_sub', lang)}</p> : null;
  const to = client ? <div className="cv-to"><span>{T('q.preparedFor')}</span><strong><bdi>{client}</bdi></strong>{q.company_name && q.contact_name && <small><bdi>{q.contact_name}</bdi></small>}</div> : null;
  const facts = <dl className="cv-meta">{meta.map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}</dl>;
  const lines = contact.length > 0 ? <p className="cv-contact">{contact.map((x, i) => <span key={i}><bdi>{x}</bdi></span>)}</p> : null;
  if (o.cover === 'band') {
    return (
      <section className="doc-cover cv-band">
        <div className="cv-side">{logo && <div className="cv-plate">{logo}</div>}<div className="cv-side-end"><strong>{company.name}</strong>{lines}</div></div>
        <div className="cv-main"><div className="cv-head">{title}{sub}</div>{to}{facts}</div>
      </section>
    );
  }
  if (o.cover === 'block') {
    return (
      <section className="doc-cover cv-block">
        <div className="cv-top">{logo ? <div className="cv-plate">{logo}</div> : <strong className="cv-name">{company.name}</strong>}<div className="cv-head">{title}{sub}</div></div>
        <div className="cv-main">{to}{facts}<div className="cv-base"><strong>{company.name}</strong>{lines}</div></div>
      </section>
    );
  }
  return (
    <section className="doc-cover cv-frame">
      <div className="cv-brand">{logo || <strong className="cv-name">{company.name}</strong>}</div>
      <div className="cv-head">{title}<i className="cv-rule" />{sub}</div>
      {to}
      {facts}
      <div className="cv-base">{logo && <strong>{company.name}</strong>}{lines}</div>
    </section>
  );
}

export default function QuoteDoc({ q, company: saved, totals, template }) {
  const lang = q.lang || getLang();
  // The company's name and address in the quote's own language (the other language fills in where one is missing).
  const company = { ...saved, name: pick(saved, 'name', lang), address: pick(saved, 'address', lang) };
  const T = tl(lang);
  const sections = (template?.sections || []).filter((s) => s.enabled);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const style = { '--doc-accent': template?.accent || '#0E3A45' };
  const o = optsOf(template);
  const cls = `quote-doc lay-${o.layout}`;
  const meta = <Meta q={q} T={T} o={o} lang={lang} template={template} />;
  const fin = <Financial q={q} totals={totals} T={T} o={o} lang={lang} />;
  const foot = footOf(company, o, lang, T);
  const inHead = o.contact_place === 'header';
  const cover = o.cover !== 'none' ? <Cover q={q} company={company} template={template} o={o} lang={lang} T={T} /> : null;
  if (!sections.length) {
    return (
      <div className={cls} dir={dir} lang={lang} style={style}>
        {cover}
        <Sheet foot={foot}>
        <section className={cover ? 'doc-section page-break' : 'doc-section'}>
          <Page foot={foot}>
            <header className="sheet-head">
              <div>
                {template?.logo && <img className="doc-logo" src={template.logo} alt="" />}
                <h1>{company.name}</h1>
                {inHead && <CompanyLines company={company} T={T} o={o} />}
              </div>
              {meta}
            </header>
            <To q={q} T={T} o={o} />
            {fin}
            <ProductFeatures q={q} lang={lang} T={T} />
            {o.show.prepared_by && q.created_by_name && <p className="sheet-foot">{T('q.preparedBy')}: {q.created_by_name}</p>}
          </Page>
        </section>
        </Sheet>
        {foot && <div className="doc-pagefoot fixed">{foot}</div>}
      </div>
    );
  }
  const values = quoteValues(q, company, totals, money2, template);
  // With a designed cover on, the written cover page steps aside so the quote does not open with two covers.
  const shown = cover ? sections.filter((x) => x.id !== 'cover') : sections;
  // A template saved before product features existed has no place for them: they go just above the prices.
  const placed = (template.sections || []).some((s) => s.kind === 'product_features');
  return (
    <div className={cls} dir={dir} lang={lang} style={style}>
      {cover}
      <Sheet foot={foot}>
      {shown.map((s, i) => {
        const html = pick(s, 'html', lang);
        const band = s.center ? null : (
          <header className="doc-band">
            {template.logo && <img className="doc-logo" src={template.logo} alt="" />}
            <strong>{company.name}</strong><span className="doc-band-end">{pick(s, 'title', lang)}</span>
          </header>
        );
        return (
          <section key={s.id} className={`doc-section${(i > 0 || cover) && s.new_page ? ' page-break' : ''}${s.center ? ' doc-center' : ''}`}>
            <Page head={band} foot={s.center ? null : foot}>
              {s.center && template.logo && <img className="doc-logo big" src={template.logo} alt="" />}
              {/* Cleaned by the server when the template was saved; placeholder values are escaped. */}
              {html && <div className="doc-html" dangerouslySetInnerHTML={{ __html: fillVars(html, values) }} />}
              {s.kind === 'product_features' && <ProductFeatures q={q} lang={lang} T={T} />}
              {s.kind === 'financial' && (
                <>
                  {!placed && <ProductFeatures q={q} lang={lang} T={T} />}
                  {inHead && <div className="doc-co"><CompanyLines company={company} T={T} o={o} /></div>}
                  <div className="sheet-head slim"><To q={q} T={T} o={o} />{meta}</div>
                  {fin}
                </>
              )}
            </Page>
          </section>
        );
      })}
      </Sheet>
      {foot && <div className="doc-pagefoot fixed">{foot}</div>}
    </div>
  );
}
