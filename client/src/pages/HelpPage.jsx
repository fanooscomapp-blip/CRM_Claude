import { useMemo, useState } from 'react';
import { t, getLang } from '../lib/i18n.js';
import { helpContent } from '../lib/helpContent.js';
import { HELP_FOR } from '../lib/helpMap.js';
import { useSupport, supportLink } from './SupportButton.jsx';

// The guide the subscriber can open at any time: topics by area, with a search over titles, steps and search words.
// [[label.key]] in the text becomes that button's or field's real name, shown in bold.
const TOKEN = /\[\[([a-zA-Z0-9.]+)\]\]/g;
const plain = (s) => s.replace(TOKEN, (_, k) => t(k));
const rich = (s) => s.split(TOKEN).map((part, i) => (i % 2 ? <b key={i} className="help-ui">{t(part)}</b> : part));
const flat = (body) => body.map((b) => (Array.isArray(b) ? b.join(' ') : b)).join(' ');
const norm = (s) => String(s).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '');

// One topic: its question, and the answer when open.
function Topic({ x, isOpen, onToggle }) {
  return (
    <div className={isOpen ? 'help-topic open' : 'help-topic'}>
      <button type="button" className="help-q" aria-expanded={isOpen} onClick={onToggle}>
        <span>{x.title}</span><span className="help-chev" aria-hidden="true">{isOpen ? '–' : '+'}</span>
      </button>
      {isOpen && (
        <div className="help-a">
          {x.body.map((b, i) => (Array.isArray(b)
            ? <ol key={i}>{b.map((step, j) => <li key={j}>{rich(step)}</li>)}</ol>
            : <p key={i}>{rich(b)}</p>))}
        </div>
      )}
    </div>
  );
}

// Help for the screen the person is on: a panel at the side with that screen's topics, so they keep their place.
export function HelpPanel({ screen, title, onClose, onAll }) {
  const ids = HELP_FOR[screen] || [];
  const all = helpContent(getLang()).flatMap((g) => g.topics);
  const topics = ids.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const [open, setOpen] = useState(topics[0]?.id || null);
  return (
    <div className="help-drawer-back" onClick={onClose}>
      <aside className="help-drawer" role="dialog" aria-label={t('help.forScreen')} onClick={(e) => e.stopPropagation()}>
        <header>
          <div><small className="muted">{t('help.forScreen')}</small><h2>{title}</h2></div>
          <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </header>
        <div className="help-drawer-body">
          {topics.map((x) => <Topic key={x.id} x={x} isOpen={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} />)}
          {topics.length === 0 && <p className="muted">{t('help.none')}</p>}
        </div>
        <footer><button type="button" onClick={onAll}>{t('help.openAll')}</button></footer>
      </aside>
    </div>
  );
}

export default function HelpPage({ who }) {
  const support = useSupport();
  const lang = getLang();
  // Searched once per language: every topic with its labels already written out.
  const groups = useMemo(() => helpContent(lang).map((g) => ({
    ...g, topics: g.topics.map((x) => ({ ...x, hay: norm(`${x.title} ${x.keys} ${plain(flat(x.body))}`) })),
  })), [lang]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [only, setOnly] = useState(null); // one area at a time, or all
  const words = norm(q).split(/\s+/).filter(Boolean);
  const shown = groups.filter((g) => words.length || !only || g.group === only)
    .map((g) => ({ ...g, topics: g.topics.filter((x) => words.every((w) => x.hay.includes(w))) })).filter((g) => g.topics.length);
  const count = shown.reduce((n, g) => n + g.topics.length, 0);
  return (
    <div className="help-page">
      <section className="card help-head">
        <p className="muted">{t('help.intro')}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('help.search')} aria-label={t('help.search')} />
        {words.length > 0
          ? <small className="muted">{count === 0 ? t('help.none') : `${count} ${t('help.found')}`}</small>
          : (
            <div className="help-areas">
              <button type="button" className={only ? '' : 'active'} onClick={() => setOnly(null)}>{t('help.all')}</button>
              {groups.map((g) => <button key={g.group} type="button" className={only === g.group ? 'active' : ''} onClick={() => setOnly(g.group)}>{g.group}</button>)}
            </div>
          )}
      </section>
      {support && <section className="card help-contact"><span>{t('help.contact')}</span><a className="btn-wa" href={supportLink(support, who)} target="_blank" rel="noopener noreferrer">{t('sup.label')}</a></section>}
      {shown.map((g) => (
        <section key={g.group} className="card help-group">
          <h2>{g.group}</h2>
          {g.topics.map((x) => {
            const isOpen = open === x.id || (words.length > 0 && count <= 3);
            return <Topic key={x.id} x={x} isOpen={isOpen} onToggle={() => setOpen(open === x.id ? null : x.id)} />;
          })}
        </section>
      ))}
    </div>
  );
}
