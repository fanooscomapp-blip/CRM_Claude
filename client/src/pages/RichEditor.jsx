import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n.js';
import { VARS } from '../lib/quoteTemplate.js';

// A small word-processor-style editor: formatting buttons, tables, placeholders, and an HTML view for those who want it.
// Mount it with a `key` per document; it reads `value` once and reports every change through `onChange`.
export default function RichEditor({ value, onChange }) {
  const box = useRef(null);
  const [source, setSource] = useState(false);
  const [html, setHtml] = useState(value || '');
  useEffect(() => { if (!source && box.current) box.current.innerHTML = html; }, [source]);
  const changed = (next) => { setHtml(next); onChange(next); };
  const run = (cmd, arg) => { box.current?.focus(); document.execCommand(cmd, false, arg); changed(box.current.innerHTML); };
  const insertTable = () => run('insertHTML', `<table style="width:100%"><thead><tr><th>${t('re.col')} 1</th><th>${t('re.col')} 2</th><th>${t('re.col')} 3</th></tr></thead><tbody><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p><br></p>`);
  const B = ({ cmd, arg, label, children }) => <button type="button" title={label} aria-label={label} onMouseDown={(e) => { e.preventDefault(); run(cmd, arg); }}>{children}</button>;
  return (
    <div className="rich">
      <div className="rich-bar">
        {!source && (
          <>
            <B cmd="formatBlock" arg="h1" label={t('re.h1')}>H1</B><B cmd="formatBlock" arg="h2" label={t('re.h2')}>H2</B><B cmd="formatBlock" arg="p" label={t('re.p')}>¶</B>
            <B cmd="bold" label={t('re.bold')}><b>B</b></B><B cmd="italic" label={t('re.italic')}><i>I</i></B><B cmd="underline" label={t('re.underline')}><u>U</u></B>
            <B cmd="insertUnorderedList" label={t('re.ul')}>•</B><B cmd="insertOrderedList" label={t('re.ol')}>1.</B>
            <B cmd="justifyRight" label={t('re.right')}>⇥</B><B cmd="justifyCenter" label={t('re.center')}>↔</B><B cmd="justifyLeft" label={t('re.left')}>⇤</B>
            <button type="button" title={t('re.table')} onMouseDown={(e) => { e.preventDefault(); insertTable(); }}>{t('re.table')}</button>
            <select value="" aria-label={t('re.var')} onChange={(e) => { if (e.target.value) run('insertText', `{{${e.target.value}}}`); }}>
              <option value="">{t('re.var')}</option>
              {VARS.map((v) => <option key={v} value={v}>{t(`var.${v}`)}</option>)}
            </select>
          </>
        )}
        <div className="spacer" />
        <button type="button" className={source ? 'on' : ''} onClick={() => setSource(!source)}>{'</>'} HTML</button>
      </div>
      {source
        ? <textarea className="rich-source" dir="ltr" rows="12" value={html} onChange={(e) => changed(e.target.value)} spellCheck={false} />
        : <div ref={box} className="rich-box doc-html" contentEditable suppressContentEditableWarning onInput={() => changed(box.current.innerHTML)} />}
    </div>
  );
}
