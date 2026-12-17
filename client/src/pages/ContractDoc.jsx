import { tl } from '../lib/i18n.js';
import { optsOf } from '../lib/quoteTemplate.js';
import { contractValues, BLANK } from '../lib/contractTemplate.js';
import { Page, Sheet, footOf } from './QuoteDoc.jsx';

const TOKEN = /(\{\{\s*[a-z_]+\s*\}\})/;
// A line of the company's wording with its placeholders filled. A value that is missing prints as a dotted gap to
// fill in by hand, so an unfinished contract never reads as if a detail were simply absent.
function Line({ text, values }) {
  return text.split(TOKEN).map((part, i) => {
    const m = /^\{\{\s*([a-z_]+)\s*\}\}$/.exec(part);
    if (!m) return part;
    if (!(m[1] in values) || typeof values[m[1]] !== 'string') return part;
    return values[m[1]] ? <bdi key={i} className="cd-val">{values[m[1]]}</bdi> : <span key={i} className="cd-gap">{BLANK}</span>;
  });
}
// Who to talk to on each side, as a table. Empty cells stay dotted so they can be filled in by hand.
function Contacts({ rows, T }) {
  const cell = (v, ltr) => (v ? <bdi dir={ltr ? 'ltr' : undefined}>{v}</bdi> : <span className="cd-gap">{BLANK}</span>);
  return (
    <table className="cd-contacts">
      <thead><tr><th>{T('cd.ct.side')}</th><th>{T('cd.name')}</th><th>{T('cd.ct.email')}</th><th>{T('cd.ct.phone')}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.side}><th scope="row">{T(`cd.ct.${r.side}`)}</th><td>{cell(r.name)}</td><td>{cell(r.email, true)}</td><td>{cell(r.phone, true)}</td></tr>)}</tbody>
    </table>
  );
}
// Text as paragraphs. The two block placeholders (payment plan, bank details) open into their own lines first.
function Body({ text, values, T }) {
  // The contact table needs a line of its own: wherever it was written, it is moved onto one.
  const open = (text || '').replace(/\{\{\s*(payments|bank)\s*\}\}/g, (m, k) => values[k] || BLANK).replace(/\s*\{\{\s*contacts\s*\}\}\s*/g, '\n{{contacts}}\n');
  return open.split('\n').filter((l) => l.trim()).map((l, i) => {
    if (l.trim() === '{{contacts}}') return <Contacts key={i} rows={values.contacts} T={T} />;
    const item = /^\s*-\s+/.test(l);
    return <p key={i} className={item ? 'cd-item' : /^\s*\d+[.)]\s/.test(l) ? 'cd-num' : undefined}><Line text={item ? l.replace(/^\s*-\s+/, '') : l} values={values} /></p>;
  });
}

// The contract as it prints: heading, opening, numbered clauses, then a place for both sides to sign.
export default function ContractDoc({ doc, template }) {
  const lang = template.lang === 'en' ? 'en' : 'ar';
  const T = tl(lang);
  const values = contractValues(doc, template, lang);
  const look = doc.look || {};
  const company = { ...doc.company, name: values.company_name, address: values.company_address };
  const foot = template.footer === false ? null : footOf(company, optsOf({ opts: look.opts || undefined }), lang, T);
  const clauses = (template.clauses || []).filter((c) => c.title || c.text);
  const side = (label, name, who) => (
    <div className="cd-sign">
      <strong>{label}</strong>
      <p><bdi>{name || BLANK}</bdi></p>
      <p>{T('cd.name')}: <bdi>{who || BLANK}</bdi></p>
      <p>{T('cd.date')}: <span className="cd-gap">{BLANK}</span></p>
      <p>{T('cd.signature')}: <span className="cd-gap">{BLANK}</span></p>
    </div>
  );
  return (
    <div className={template.divider ? 'quote-doc contract-doc cd-lined' : 'quote-doc contract-doc'} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} style={{ '--doc-accent': look.accent || '#0E3A45' }}>
      <Sheet foot={foot}>
      <section className="doc-section">
        <Page foot={foot}>
          <header className="cd-head">
            {look.logo && template.logo !== false && <img className="doc-logo" src={look.logo} alt="" />}
            <h1>{template.title || T('cd.title')}</h1>
            {template.subtitle && <p className="cd-sub">{template.subtitle}</p>}
          </header>
          <div className="cd-intro"><Body text={template.intro} values={values} T={T} /></div>
          {clauses.map((c, i) => (
            <section key={i} className="cd-clause">
              <h2>{i + 1}. {c.title}</h2>
              <Body text={c.text} values={values} T={T} />
            </section>
          ))}
          <div className="cd-signs">
            {side(T('cd.first'), values.company_name, values.company_signatory)}
            {side(T('cd.second'), values.client_name, values.client_signatory)}
          </div>
        </Page>
      </section>
      </Sheet>
      {foot && <div className="doc-pagefoot fixed">{foot}</div>}
    </div>
  );
}
