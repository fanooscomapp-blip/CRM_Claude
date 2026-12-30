import { useEffect, useState } from 'react';
import { t } from '../lib/i18n.js';
import { setNumberAsker } from '../lib/wa.js';

// "Which number do you send from?" - shown when a new chat could start on more than one of the company's numbers.
export default function NumberPick() {
  const [ask, setAsk] = useState(null); // { numbers, done }
  useEffect(() => {
    setNumberAsker((numbers) => new Promise((done) => setAsk({ numbers, done })));
    return () => setNumberAsker(null);
  }, []);
  if (!ask) return null;
  const answer = (id) => { ask.done(id); setAsk(null); };
  return (
    <div className="overlay top">
      <div className="card modal small" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={() => answer(null)} aria-label={t('common.close')}>✕</button>
        <h2>{t('wa.pickNumber')}</h2>
        <div className="number-pick">
          {ask.numbers.map((n) => <button key={n.id} type="button" onClick={() => answer(n.id)}><strong>{n.label || n.display_phone}</strong>{n.label && <small className="muted num" dir="ltr"> {n.display_phone}</small>}</button>)}
        </div>
      </div>
    </div>
  );
}
