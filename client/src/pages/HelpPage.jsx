import { useMemo, useState } from 'react';
import { t, getLang } from '../lib/i18n.js';
import { helpContent } from '../lib/helpContent.js';
import { useSupport, supportLink } from './SupportButton.jsx';

// Help the subscriber can open at any time: topics by area, with a search over titles, steps and search words.
const flat = (body) => body.map((b) => (Array.isArray(b) ? b.join(' ') : b)).join(' ');
const norm = (s) => String(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '');

export default function HelpPage({ who }) {
  const support = useSupport();
  const groups = helpContent(getLang());
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const shown = useMemo(() => groups.map((g) => ({
    ...g, topics: g.topics.filter((x) => { const hay = norm(`${x.title} ${x.keys} ${flat(x.body)}`); return words.every((w) => hay.includes(w)); }),
  })).filter((g) => g.topics.length), [groups, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = shown.reduce((n, g) => n + g.topics.length, 0);
  return (
    <div className="help-page">
      <section className="card help-head">
        <p className="muted">{t('help.intro')}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('help.search')} aria-label={t('help.search')} />
        {words.length > 0 && <small className="muted">{count === 0 ? t('help.none') : `${count} ${t('help.found')}`}</small>}
      </section>
      {support && <section className="card help-contact"><span>{t('help.contact')}</span><a className="btn-wa" href={supportLink(support, who)} target="_blank" rel="noopener noreferrer">{t('sup.label')}</a></section>}
      {shown.map((g) => (
        <section key={g.group} className="card help-group">
          <h2>{g.group}</h2>
          {g.topics.map((x) => {
            const isOpen = open === x.id || (words.length > 0 && count <= 3);
            return (
              <div key={x.id} className={isOpen ? 'help-topic open' : 'help-topic'}>
                <button type="button" className="help-q" aria-expanded={isOpen} onClick={() => setOpen(open === x.id ? null : x.id)}>
                  <span>{x.title}</span><span className="help-chev" aria-hidden="true">{isOpen ? '–' : '+'}</span>
                </button>
                {isOpen && (
                  <div className="help-a">
                    {x.body.map((b, i) => (Array.isArray(b)
                      ? <ol key={i}>{b.map((step, j) => <li key={j}>{step}</li>)}</ol>
                      : <p key={i}>{b}</p>))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
