import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t, tl, getLang } from '../lib/i18n.js';
import { logoOf } from '../lib/theme.js';
import RichEditor from './RichEditor.jsx';
import QuoteDoc from './QuoteDoc.jsx';
import { defaultSections, previewTotals, optsOf, quoteNo } from '../lib/quoteTemplate.js';

// The quote shown beside the settings: made-up numbers, with both a subscription and a one-time fee so every part shows.
const sample = (lang) => ({
  seq: 12, lang, issue_date: new Date().toISOString().slice(0, 10), valid_until: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), currency: 'EGP', discount_pct: 10, tax_rate: 14,
  // Plainly placeholders: a preview must never look like it names a real company or person.
  contact_name: lang === 'ar' ? '[اسم العميل]' : '[Client name]', company_name: lang === 'ar' ? '[شركة العميل]' : '[Client company]', contact_phone: '0000000000', contact_email: 'client@example.com',
  created_by_name: lang === 'ar' ? '[اسم الموظف]' : '[Employee name]', created_by_code: 'AB', notes: lang === 'ar' ? 'الأسعار سارية خلال مدة العرض.' : 'Prices hold for the validity of this offer.',
  items: [
    { description: lang === 'ar' ? 'اشتراك النظام' : 'System subscription', quantity: 40, unit: lang === 'ar' ? 'مستخدم' : 'user', unit_price: 50, discount_pct: 0, billing: 'recurring' },
    { description: lang === 'ar' ? 'الإعداد والتدريب' : 'Setup and training', quantity: 1, unit_price: 3000, discount_pct: 5, billing: 'one_time' }],
  product_features: [{ product_id: 'sample', name: 'منتج تجريبي', name_en: 'Sample product', features: [
    { name: 'خاصية أولى', name_en: 'First feature', description: 'وصف الخاصية كما يُكتب في المنتج.', description_en: 'The description as written on the product.' }] }],
});
const ACCENTS = ['#0E3A45', '#1F5FBF', '#3F47C8', '#7340C2', '#A62E63', '#B4530C', '#23803F', '#1F2933'];
const COLS = [['num', '#'], ['qty', 'q.qty'], ['price', 'q.price'], ['disc', 'q.disc'], ['total', 'q.lineTotal']];
const LABELS = [['item', 'q.item'], ['qty', 'q.qty'], ['price', 'q.price'], ['disc', 'q.disc'], ['total', 'q.lineTotal']];

const Switch = ({ on, onChange, children }) => (
  <label className="qs-switch"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><span className="qs-track" aria-hidden="true" /><span>{children}</span></label>
);

// One screen for everything a quote shows: plain questions on one side, the quote itself on the other, changing as you answer.
export default function QuoteSettings() {
  const [f, setF] = useState(null);          // the template (accent, logo, sections, opts)
  const [co, setCo] = useState(null);        // company details printed on the quote
  const [rule, setRule] = useState(null);    // when a quote needs a manager's approval
  const [lang, setLang] = useState(getLang());
  const [panel, setPanel] = useState('look');
  const [openSec, setOpenSec] = useState(null);
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [peek, setPeek] = useState(false);   // phones: the preview opens as a full screen
  const logoIn = useRef(null); const signIn = useRef(null);
  useEffect(() => {
    Promise.all([api('/settings/quote-template'), api('/settings/company'), api('/settings/approvals')]).then(([tp, c, r]) => { setF({ ...tp, opts: optsOf(tp) }); setCo(c); setRule(r); }).catch((e) => setMsg({ ok: false, text: e.message }));
  }, []);
  if (!f || !co || !rule) return msg ? <section className="card"><p className="error">{msg.text}</p></section> : null;

  const en = lang === 'en';
  const T = tl(lang);
  const o = f.opts;
  const touch = () => { setDirty(true); setMsg(null); };
  const setT = (patch) => { setF((cur) => ({ ...cur, ...patch })); touch(); };
  const setO = (patch) => { setF((cur) => ({ ...cur, opts: { ...cur.opts, ...patch } })); touch(); };
  const setIn = (group, k, v) => setO({ [group]: { ...o[group], [k]: v } });
  const setC = (k) => (e) => { setCo({ ...co, [k]: e.target.value }); touch(); };
  const L = (k) => (en ? `${k}_en` : k); // the field for the language being edited
  const setSec = (id, patch) => setT({ sections: f.sections.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const move = (i, d) => { const next = [...f.sections]; const j = i + d; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; setT({ sections: next }); };
  const addSec = () => { const id = `s-${Date.now().toString(36)}`; setT({ sections: [...f.sections, { id, kind: 'text', title: en ? '' : t('qt.newSection'), title_en: en ? t('qt.newSection') : '', enabled: true, new_page: true, center: false, html: '', html_en: '' }] }); setOpenSec(id); };
  const pickImg = (apply) => async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try { apply(await logoOf(file)); } catch { setMsg({ ok: false, text: t('qt.logoRule') }); }
  };
  const save = async () => {
    try {
      const [tp, c] = await Promise.all([api('/settings/quote-template', { method: 'PUT', body: f }), api('/settings/company', { method: 'PUT', body: co }),
        api('/settings/approvals', { method: 'PUT', body: { mode: rule.mode, discount_over: rule.mode === 'rules' && rule.discount_over !== '' && rule.discount_over != null ? Number(rule.discount_over) : null, total_over: rule.mode === 'rules' && rule.total_over !== '' && rule.total_over != null ? Number(rule.total_over) : null } })]);
      setF({ ...tp, opts: optsOf(tp) }); setCo(c); setRev((n) => n + 1); setDirty(false); setMsg({ ok: true, text: t('qt.saved') });
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };

  const q = sample(lang);
  const doc = <QuoteDoc q={q} company={co} totals={previewTotals(q.items, q.discount_pct, q.tax_rate, q.discount_amount)} template={f} />;
  const Panel = ({ id, title, hint, children }) => (
    <div className={panel === id ? 'qs-panel open' : 'qs-panel'}>
      <button type="button" className="qs-panel-head" aria-expanded={panel === id} onClick={() => setPanel(panel === id ? null : id)}>
        <span><strong>{title}</strong><small>{hint}</small></span><span className="qs-chev" aria-hidden="true">{panel === id ? '−' : '+'}</span>
      </button>
      {panel === id && <div className="qs-panel-body">{children}</div>}
    </div>
  );

  return (
    <div className="qs">
      <div className="qs-side">
        <div className="qs-top">
          <div><h2>{t('qs.title')}</h2><p className="muted">{t('qs.help')}</p></div>
          <div className="seg" role="group" aria-label={t('qt.editLang')}>
            <button type="button" className={en ? '' : 'active'} onClick={() => setLang('ar')}>{t('q.lang.ar')}</button>
            <button type="button" className={en ? 'active' : ''} onClick={() => setLang('en')}>{t('q.lang.en')}</button>
          </div>
        </div>

        {Panel({ id: 'look', title: t('qs.look'), hint: t('qs.lookHint'), children: <>
          <div className="qs-layouts" role="radiogroup" aria-label={t('qs.layout')}>
            {['classic', 'modern', 'minimal'].map((k) => (
              <label key={k} className={o.layout === k ? 'qs-layout active' : 'qs-layout'}>
                <input type="radio" name="qs-layout" checked={o.layout === k} onChange={() => setO({ layout: k })} />
                <span className={`qs-thumb ${k}`} style={{ '--a': f.accent }}><i /><i /><i /><i /></span>{t(`qs.lay.${k}`)}
              </label>
            ))}
          </div>
          <div className="qs-field">{t('qt.accent')}
            <div className="qs-colors">
              {ACCENTS.map((c) => <button key={c} type="button" className={f.accent.toLowerCase() === c.toLowerCase() ? 'active' : ''} style={{ background: c }} onClick={() => setT({ accent: c })} aria-label={c} />)}
              <input type="color" value={f.accent} onChange={(e) => setT({ accent: e.target.value })} aria-label={t('qs.otherColor')} title={t('qs.otherColor')} />
            </div>
          </div>
          <div className="qs-field">{t('qt.logo')}
            <div className="qs-img">
              {f.logo && <img src={f.logo} alt="" />}
              <input ref={logoIn} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickImg((v) => setT({ logo: v }))} />
              <button type="button" onClick={() => logoIn.current.click()}>{f.logo ? t('br.changeLogo') : t('br.pickLogo')}</button>
              {f.logo && <button type="button" className="link" onClick={() => setT({ logo: null })}>{t('br.removeLogo')}</button>}
            </div>
          </div>
        </> })}

        {Panel({ id: 'cover', title: t('qs.cover'), hint: t('qs.coverHint'), children: <>
          <div className="qs-layouts four" role="radiogroup" aria-label={t('qs.cover')}>
            {['none', 'frame', 'band', 'block'].map((k) => (
              <label key={k} className={o.cover === k ? 'qs-layout active' : 'qs-layout'}>
                <input type="radio" name="qs-cover" checked={o.cover === k} onChange={() => setO({ cover: k })} />
                <span className={`qs-cthumb ${k}`} style={{ '--a': f.accent }}><i /><b /><u /></span>{t(`qs.cv.${k}`)}
              </label>
            ))}
          </div>
          {o.cover !== 'none' && <>
            <label>{t('qs.coverSub')}<input dir={en ? 'ltr' : 'rtl'} value={o[L('cover_sub')]} maxLength={140} placeholder={t('qs.coverSubEx')} onChange={(e) => setO({ [L('cover_sub')]: e.target.value })} /></label>
            <p className="muted">{t('qs.coverHelp')}</p>
          </>}
        </> })}

        {Panel({ id: 'company', title: t('qs.company'), hint: t('qs.companyHint'), children: <>
          <p className="qs-langnote">{t(en ? 'qs.editingEn' : 'qs.editingAr')}</p>
          <label>{t('co.name')}<input dir={en ? 'ltr' : 'rtl'} value={co[L('name')] || ''} placeholder={en ? co.name : co.name_en} onChange={setC(L('name'))} maxLength={160} /></label>
          <label>{t('co.address')}<input dir={en ? 'ltr' : 'rtl'} value={co[L('address')] || ''} placeholder={en ? co.address : co.address_en} onChange={setC(L('address'))} maxLength={300} /></label>
          <div className="row">
            <label>{t('lead.phone')}<input dir="ltr" value={co.phone} onChange={setC('phone')} /></label>
            <label>{t('lead.email')}<input dir="ltr" value={co.email} onChange={setC('email')} /></label>
          </div>
          <label>{t('q.taxNumber')}<input dir="ltr" value={co.tax_number} onChange={setC('tax_number')} /></label>
          <label>{t('qs.contactPlace')}
            <select value={o.contact_place} onChange={(e) => setO({ contact_place: e.target.value })}>
              <option value="footer">{t('qs.place.footer')}</option><option value="header">{t('qs.place.header')}</option><option value="none">{t('qs.place.none')}</option>
            </select>
          </label>
          <div className="qs-field">{t('qs.showOnQuote')}</div>
          <div className="qs-switches">
            <Switch on={o.show.address} onChange={(v) => setIn('show', 'address', v)}>{t('co.address')}</Switch>
            <Switch on={o.show.phone} onChange={(v) => setIn('show', 'phone', v)}>{t('lead.phone')}</Switch>
            <Switch on={o.show.email} onChange={(v) => setIn('show', 'email', v)}>{t('lead.email')}</Switch>
            <Switch on={o.show.tax_number} onChange={(v) => setIn('show', 'tax_number', v)}>{t('q.taxNumber')}</Switch>
          </div>
          <div className="qs-field">{t('qs.clientOnQuote')}</div>
          <div className="qs-switches">
            <Switch on={o.show.client_phone} onChange={(v) => setIn('show', 'client_phone', v)}>{t('lead.phone')}</Switch>
            <Switch on={o.show.client_email} onChange={(v) => setIn('show', 'client_email', v)}>{t('lead.email')}</Switch>
          </div>
        </> })}

        {Panel({ id: 'table', title: t('qs.table'), hint: t('qs.tableHint'), children: <>
          <div className="qs-field">{t('qs.columns')}</div>
          <div className="qs-switches">
            {COLS.map(([k, key]) => <Switch key={k} on={o.cols[k]} onChange={(v) => setIn('cols', k, v)}>{key === '#' ? t('qs.colNum') : T(key)}</Switch>)}
          </div>
          <div className="qs-field">{t('qs.rename')}<small className="muted">{t('qs.renameHelp')}</small></div>
          <div className="qs-labels">
            {LABELS.map(([k, key]) => (
              <label key={k}>{T(key)}<input dir={en ? 'ltr' : 'rtl'} value={o.labels[L(k)]} placeholder={T(key)} maxLength={40} onChange={(e) => setIn('labels', L(k), e.target.value)} /></label>
            ))}
          </div>
          <label>{t('qs.period')}
            <select value={o.period} onChange={(e) => setO({ period: e.target.value })}>
              <option value="none">{t('qs.period.none')}</option><option value="year">{t('qs.period.year')}</option><option value="month">{t('qs.period.month')}</option>
            </select>
          </label>
          <p className="muted">{t('qs.periodHelp')}</p>
          <div className="row">
            <label>{t('q.currency')}<input dir="ltr" value={co.currency} onChange={setC('currency')} maxLength={8} /></label>
            <label>{t('co.defaultTax')}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={co.tax_rate} onChange={setC('tax_rate')} /></label>
          </div>
        </> })}

        {Panel({ id: 'number', title: t('qs.number'), hint: t('qs.numberHint'), children: <>
          <label>{t('qs.docTitle')}<input dir={en ? 'ltr' : 'rtl'} value={o[L('title')]} placeholder={T('q.title')} maxLength={60} onChange={(e) => setO({ [L('title')]: e.target.value })} /></label>
          <div className="row">
            <label>{t('qs.prefix')}<input dir="ltr" value={o.number_prefix} placeholder="Q-" maxLength={12} onChange={(e) => setO({ number_prefix: e.target.value.replace(/[^\w\-/. ]/g, '') })} /></label>
            <label>{t('qs.pad')}
              <select value={o.number_pad} onChange={(e) => setO({ number_pad: Number(e.target.value) })}>
                {[0, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 0 ? '12' : String(12).padStart(n, '0')}</option>)}
              </select>
            </label>
          </div>
          <Switch on={o.number_emp} onChange={(v) => setO({ number_emp: v })}>{t('qs.numEmp')}</Switch>
          {o.number_emp && <p className="muted">{t('qs.numEmpHelp')}</p>}
          <Switch on={o.number_year} onChange={(v) => setO({ number_year: v })}>{t('qs.numYear')}</Switch>
          {(o.number_emp || o.number_year) && (
            <label>{t('qs.numSep')}
              <select value={o.number_sep} onChange={(e) => setO({ number_sep: e.target.value })}>
                {['-', '/', '.', ''].map((x) => <option key={x || 'none'} value={x}>{x ? `${x}   (SM${x}0012)` : t('qs.numSepNone')}</option>)}
              </select>
            </label>
          )}
          <p className="qs-example">{t('qs.numExample')} <b dir="ltr">{quoteNo(12, f, { code: 'SM' })}</b></p>
          <p className="muted">{t('qs.numFixed')}</p>
          <label>{t('qs.validDays')}<input dir="ltr" type="number" min="0" max="365" value={o.valid_days || ''} placeholder="0" onChange={(e) => setO({ valid_days: Math.min(365, Math.max(0, Math.round(Number(e.target.value)) || 0)) })} /></label>
          <p className="muted">{t('qs.validHelp')}</p>
          <Switch on={o.show.validity} onChange={(v) => setIn('show', 'validity', v)}>{t('qs.showValidity')}</Switch>
        </> })}

        {Panel({ id: 'foot', title: t('qs.foot'), hint: t('qs.footHint'), children: <>
          <label>{t('co.terms')}<textarea rows="3" dir={en ? 'ltr' : 'rtl'} value={co[L('quote_terms')] || ''} placeholder={en ? co.quote_terms : co.quote_terms_en} onChange={setC(L('quote_terms'))} /></label>
          <Switch on={o.show.notes} onChange={(v) => setIn('show', 'notes', v)}>{t('qs.showNotes')}</Switch>
          <label>{t('qs.footer')}<textarea rows="2" dir={en ? 'ltr' : 'rtl'} value={o[L('footer')]} maxLength={300} placeholder={t('qs.footerEx')} onChange={(e) => setO({ [L('footer')]: e.target.value })} /></label>
          <label>{t('qs.sign')}
            <select value={o.signature} onChange={(e) => setO({ signature: e.target.value })}>
              <option value="none">{t('qs.sign.none')}</option><option value="line">{t('qs.sign.line')}</option><option value="image">{t('qs.sign.image')}</option>
            </select>
          </label>
          {o.signature !== 'none' && <label>{t('qs.signName')}<input dir={en ? 'ltr' : 'rtl'} value={o[L('signature_name')]} placeholder={T('q.signature')} maxLength={80} onChange={(e) => setO({ [L('signature_name')]: e.target.value })} /></label>}
          {o.signature === 'image' && (
            <div className="qs-img">
              {o.signature_img && <img src={o.signature_img} alt="" />}
              <input ref={signIn} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pickImg((v) => setO({ signature_img: v }))} />
              <button type="button" onClick={() => signIn.current.click()}>{t('qs.signPick')}</button>
            </div>
          )}
          <Switch on={o.show.prepared_by} onChange={(v) => setIn('show', 'prepared_by', v)}>{t('qs.showPrepared')}</Switch>
        </> })}

        {Panel({ id: 'approval', title: t('ap.rule'), hint: t('ap.ruleHint'), children: <>
          <div className="qs-radios" role="radiogroup" aria-label={t('ap.rule')}>
            {['off', 'always', 'rules'].map((k) => (
              <label key={k} className="check"><input type="radio" name="ap-mode" checked={rule.mode === k} onChange={() => { setRule({ ...rule, mode: k }); touch(); }} />{t(`ap.mode.${k}`)}</label>
            ))}
          </div>
          {rule.mode === 'rules' && (
            <div className="row">
              <label>{t('ap.discOver')}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={rule.discount_over ?? ''} placeholder="10" onChange={(e) => { setRule({ ...rule, discount_over: e.target.value }); touch(); }} /></label>
              <label>{t('ap.totalOver')} ({co.currency})<input dir="ltr" type="number" min="0" step="0.01" value={rule.total_over ?? ''} placeholder="50000" onChange={(e) => { setRule({ ...rule, total_over: e.target.value }); touch(); }} /></label>
            </div>
          )}
          <p className="muted">{t(rule.mode === 'rules' ? 'ap.rulesHelp' : 'ap.help')}</p>
        </> })}

        {Panel({ id: 'pages', title: t('qs.pages'), hint: t('qs.pagesHint'), children: f.sections.length === 0 ? (
          <div className="es-box"><p className="muted">{t('qt.empty')}</p><button type="button" className="primary" onClick={() => { setT({ sections: defaultSections() }); setRev((n) => n + 1); }}>{t('qt.start')}</button></div>
        ) : (
          <>
            <ol className="qt-list">
              {f.sections.map((s, i) => (
                <li key={s.id} className={s.enabled ? '' : 'off'}>
                  <div className="qt-row">
                    <label className="check"><input type="checkbox" checked={s.enabled} onChange={(e) => setSec(s.id, { enabled: e.target.checked })} aria-label={t('qt.show')} /></label>
                    <input className="qt-title" dir={en ? 'ltr' : 'rtl'} value={(en ? s.title_en : s.title) || ''} placeholder={en ? s.title : s.title_en} onChange={(e) => setSec(s.id, { [en ? 'title_en' : 'title']: e.target.value })} maxLength={120} aria-label={t('qt.sectionTitle')} />
                    {s.kind !== 'text' && <span className="badge stage-open">{t('qt.auto')}</span>}
                    <div className="spacer" />
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('qt.up')}>↑</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === f.sections.length - 1} aria-label={t('qt.down')}>↓</button>
                    <button type="button" onClick={() => setOpenSec(openSec === s.id ? null : s.id)}>{openSec === s.id ? t('common.close') : t('qt.edit')}</button>
                    {s.kind === 'text' && <button type="button" className="danger" onClick={() => { if (window.confirm(t('qt.deleteConfirm'))) setT({ sections: f.sections.filter((x) => x.id !== s.id) }); }} aria-label={t('common.delete')}>✕</button>}
                  </div>
                  {openSec === s.id && (
                    <div className="qt-edit">
                      <div className="row">
                        <label className="check"><input type="checkbox" checked={s.new_page} onChange={(e) => setSec(s.id, { new_page: e.target.checked })} />{t('qt.newPage')}</label>
                        {s.kind === 'text' && <label className="check"><input type="checkbox" checked={s.center} onChange={(e) => setSec(s.id, { center: e.target.checked })} />{t('qt.center')}</label>}
                      </div>
                      {s.kind === 'financial' && <p className="muted">{t('qt.financialHelp')}</p>}
                      {s.kind === 'product_features' && <p className="muted">{t('qt.pfHelp')}</p>}
                      {en && !s.html_en && s.html && <p className="muted">{t('qt.translate')}</p>}
                      <div dir={en ? 'ltr' : 'rtl'}><RichEditor key={`${s.id}-${lang}-${rev}`} value={en ? s.html_en : s.html} onChange={(html) => setSec(s.id, { [en ? 'html_en' : 'html']: html })} /></div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
            <div className="actions">
              <button type="button" onClick={addSec}>{t('qt.add')}</button>
              <button type="button" className="link" onClick={() => { if (window.confirm(t('qt.resetConfirm'))) { setT({ sections: [] }); setOpenSec(null); } }}>{t('qt.reset')}</button>
            </div>
          </>
        ) })}

        <div className="qs-save">
          <button type="button" className="primary" onClick={save} disabled={!dirty}>{dirty ? t('common.save') : t('qs.savedState')}</button>
          <button type="button" className="qs-peek" onClick={() => setPeek(true)}>{t('q.preview')}</button>
          {msg && <span className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</span>}
        </div>
      </div>

      <div className="qs-view" aria-label={t('q.preview')}>
        <p className="qs-view-note">{t('qs.live')}</p>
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
