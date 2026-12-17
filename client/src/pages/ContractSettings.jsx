import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';
import { VAR_GROUPS, defaultContract, contractTemplateOf, sampleDoc } from '../lib/contractTemplate.js';
import ContractDoc from './ContractDoc.jsx';

// The company's contract wording: one template in one language, with placeholders the system fills per contract.
export default function ContractSettings() {
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState('');
  const [company, setCompany] = useState(null);
  const [look, setLook] = useState({});
  const [rule, setRule] = useState({ mode: 'off', total_over: '' });   // when a contract needs a manager's approval
  const [savedRule, setSavedRule] = useState('');
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState(null);
  const [peek, setPeek] = useState(false);
  const last = useRef(null);     // the text box the next placeholder goes into: { key, el }
  const fileRef = useRef(null);

  useEffect(() => {
    Promise.all([api('/settings/contract-template'), api('/settings/company'), api('/settings/quote-template'), api('/settings/contract-approvals')]).then(([tpl, co, qt, ar]) => {
      const r = { mode: ar.mode, total_over: ar.total_over ?? '' }; setRule(r); setSavedRule(JSON.stringify(r));
      const v = contractTemplateOf(tpl); setF(v); setSaved(tpl ? JSON.stringify(v) : ''); setCompany(co); setLook({ logo: qt.logo, accent: qt.accent, opts: qt.opts });
    }).catch((e) => setMsg({ text: e.message }));
  }, []);
  const doc = useMemo(() => (f && company ? <ContractDoc doc={{ ...sampleDoc(company, f.lang), look }} template={f} /> : null), [f, company, look]);
  if (!f) return msg ? <div className="error">{msg.text}</div> : <p className="muted">{t('app.loading')}</p>;

  const ruleDirty = JSON.stringify(rule) !== savedRule;
  const dirty = JSON.stringify(f) !== saved || ruleDirty;
  const set = (k, v) => { setF({ ...f, [k]: v }); setMsg(null); };
  const setClause = (i, patch) => set('clauses', f.clauses.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i, by) => { const list = [...f.clauses]; const [x] = list.splice(i, 1); list.splice(i + by, 0, x); set('clauses', list); setOpen(i + by); };
  const remember = (key) => (e) => { last.current = { key, el: e.target }; };
  // Drops a placeholder where the cursor was in the last text box used; with none, into the opening paragraph.
  const insert = (name) => {
    const token = `{{${name}}}`;
    const { key, el } = last.current || { key: 'intro', el: null };
    const cur = key === 'intro' ? f.intro : key === 'bank' ? f.bank : f.clauses[key]?.text ?? '';
    const at = el && el.isConnected ? el.selectionStart ?? cur.length : cur.length;
    const next = cur.slice(0, at) + token + cur.slice(el && el.isConnected ? el.selectionEnd ?? at : at);
    if (typeof key === 'number') setClause(key, { text: next }); else set(key, next);
    if (el && el.isConnected) requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at + token.length, at + token.length); });
  };
  const save = async () => {
    try {
      if (ruleDirty) {
        if (rule.mode === 'rules' && rule.total_over === '') { setMsg({ text: t('cap.needValue') }); return; }
        await api('/settings/contract-approvals', { method: 'PUT', body: { mode: rule.mode, total_over: rule.mode === 'rules' ? Number(rule.total_over) : null } });
        setSavedRule(JSON.stringify(rule));
      }
      const v = contractTemplateOf(await api('/settings/contract-template', { method: 'PUT', body: f })); setF(v); setSaved(JSON.stringify(v)); setMsg({ ok: true, text: t('common.saved') });
    } catch (err) { setMsg({ text: err.message }); }
  };
  const setLang = (lang) => {
    if (lang === f.lang) return;
    // The wording itself is in one language: changing language swaps in the built-in text of the other one.
    if (window.confirm(t('cs.langConfirm'))) { setF({ ...defaultContract(lang), place: f.place, bank: f.bank }); setOpen(null); setMsg(null); }
  };
  const exportFile = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(f, null, 2)], { type: 'application/json' })); a.download = 'contract-template.json'; a.click(); URL.revokeObjectURL(a.href);
  };
  const importFile = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const v = JSON.parse(await file.text());
      if (!v || typeof v !== 'object' || !Array.isArray(v.clauses)) throw new Error('bad');
      setF(contractTemplateOf({ ...v, lang: v.lang === 'en' ? 'en' : 'ar' })); setOpen(null); setMsg({ ok: true, text: t('cs.imported') });
    } catch { setMsg({ text: t('cs.badFile') }); }
  };
  const dir = f.lang === 'en' ? 'ltr' : 'rtl';

  return (
    <div className="qs">
      <div className="qs-side">
        <div className="qs-top">
          <div><h2>{t('cs.title')}</h2><p className="muted">{t('cs.help')}</p></div>
          <div className="seg" role="group" aria-label={t('cs.lang')}>
            <button type="button" className={f.lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>{t('q.lang.ar')}</button>
            <button type="button" className={f.lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>{t('q.lang.en')}</button>
          </div>
        </div>

        <div className="card cs-card" dir={dir}>
          <div className="row">
            <label>{t('cs.docTitle')}<input value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={200} /></label>
            <label>{t('cs.subtitle')}<input value={f.subtitle} onChange={(e) => set('subtitle', e.target.value)} maxLength={200} placeholder={t('cs.subtitleEx')} /></label>
          </div>
          <label>{t('cs.place')}<input value={f.place} onChange={(e) => set('place', e.target.value)} maxLength={120} placeholder={t('cs.placeEx')} /></label>
          <label>{t('cs.intro')}<textarea rows="7" value={f.intro} onChange={(e) => set('intro', e.target.value)} onFocus={remember('intro')} onSelect={remember('intro')} maxLength={6000} /></label>
        </div>

        <div className="cs-vars" aria-label={t('cs.vars')}>
          <p><strong>{t('cs.vars')}</strong> <span className="muted">{t('cs.varsHelp')}</span></p>
          {VAR_GROUPS.map(([g, names]) => (
            <div key={g} className="cs-var-row"><span className="muted">{t(`cs.g.${g}`)}</span>
              {names.map((n) => <button key={n} type="button" className="cs-var" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(n)}>{t(`cs.v.${n}`)}</button>)}
            </div>
          ))}
        </div>

        <h3 className="cs-h">{t('cs.clauses')} <span className="muted">({f.clauses.length})</span></h3>
        <ol className="cs-clauses" dir={dir}>
          {f.clauses.map((c, i) => (
            <li key={i} className={open === i ? 'cs-clause open' : 'cs-clause'}>
              <div className="cs-clause-head">
                <span className="cs-n" dir="ltr">{i + 1}</span>
                <input value={c.title} onChange={(e) => setClause(i, { title: e.target.value })} onFocus={() => setOpen(i)} maxLength={160} placeholder={t('cs.clauseTitle')} aria-label={t('cs.clauseTitle')} />
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('qt.up')}>↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === f.clauses.length - 1} aria-label={t('qt.down')}>↓</button>
                <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>{open === i ? t('cs.fold') : t('cs.editText')}</button>
              </div>
              {open === i && (
                <div className="cs-clause-body">
                  <textarea rows="7" value={c.text} onChange={(e) => setClause(i, { text: e.target.value })} onFocus={remember(i)} onSelect={remember(i)} maxLength={8000} aria-label={t('cs.clauseText')} />
                  <div className="cs-clause-foot"><small className="muted">{t('cs.textHelp')}</small>
                    <button type="button" className="link danger-text" onClick={() => { if (window.confirm(t('cs.removeConfirm'))) { set('clauses', f.clauses.filter((_, j) => j !== i)); setOpen(null); } }}>{t('cs.remove')}</button></div>
                </div>
              )}
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => { set('clauses', [...f.clauses, { title: '', text: '' }]); setOpen(f.clauses.length); }} disabled={f.clauses.length >= 60}>{t('cs.addClause')}</button>

        {/* Bank details moved to the company's own details; a template that still carries its own keeps it until the company fills that. */}
        <p className="muted cs-banknote">{company?.bank ? t('cs.bankFromCompany') : f.bank ? t('cs.bankOld') : t('cs.bankMissing')}</p>

        <div className="card cs-card">
          <h3 className="cs-h">{t('cs.look')}</h3>
          <label className="check"><input type="checkbox" checked={f.logo !== false} onChange={(e) => set('logo', e.target.checked)} /><span>{t('cs.showLogo')}</span></label>
          <label className="check"><input type="checkbox" checked={f.footer !== false} onChange={(e) => set('footer', e.target.checked)} /><span>{t('cs.showFooter')}<small className="muted">{t('cs.footerHelp')}</small></span></label>
          <label className="check"><input type="checkbox" checked={Boolean(f.divider)} onChange={(e) => set('divider', e.target.checked)} /><span>{t('cs.divider')}</span></label>
        </div>

        <div className="card cs-card">
          <h3 className="cs-h">{t('cap.rule')}</h3>
          <div className="qs-radios" role="radiogroup" aria-label={t('cap.rule')}>
            {['off', 'always', 'rules'].map((k) => (
              <label key={k} className="check"><input type="radio" name="cap-mode" checked={rule.mode === k} onChange={() => { setRule({ ...rule, mode: k }); setMsg(null); }} />{t(`cap.mode.${k}`)}</label>
            ))}
          </div>
          {rule.mode === 'rules' && <label>{t('cap.over')} ({company?.currency})<input dir="ltr" type="number" min="0" step="0.01" value={rule.total_over} placeholder="50000" onChange={(e) => { setRule({ ...rule, total_over: e.target.value }); setMsg(null); }} /></label>}
          <p className="muted cs-banknote">{t('cap.help')}</p>
        </div>

        <div className="cs-tools">
          <button type="button" className="link" onClick={exportFile}>{t('cs.export')}</button>
          <button type="button" className="link" onClick={() => fileRef.current.click()}>{t('cs.import')}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importFile} />
          <button type="button" className="link" onClick={() => { if (window.confirm(t('cs.resetConfirm'))) { setF({ ...defaultContract(f.lang), place: f.place, bank: f.bank }); setOpen(null); } }}>{t('cs.reset')}</button>
        </div>

        <div className="qs-save">
          <button type="button" className="primary" onClick={save} disabled={!dirty}>{dirty ? t('common.save') : t('qs.savedState')}</button>
          <button type="button" className="qs-peek" onClick={() => setPeek(true)}>{t('q.preview')}</button>
          {msg && <span className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</span>}
        </div>
      </div>

      <div className="qs-view" aria-label={t('q.preview')}>
        <p className="qs-view-note">{t('cs.live')}</p>
        <div className="qs-paper">{doc}</div>
      </div>

      {peek && (
        <div className="overlay top">
          <div className="card modal large doc-preview" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-x" onClick={() => setPeek(false)} aria-label={t('common.close')}>✕</button>
            {doc}
            <div className="actions"><button type="button" onClick={() => setPeek(false)}>{t('common.close')}</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
