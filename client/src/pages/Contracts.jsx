import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, upload, blobUrl, download } from '../lib/api.js';
import { pulseNow } from '../lib/pulse.js';
import { t, money, dateOnly } from '../lib/i18n.js';
import { contractTemplateOf } from '../lib/contractTemplate.js';
import ContractDoc from './ContractDoc.jsx';
import { printNamed } from '../lib/printNamed.js';

const CYCLES = ['none', 'custom', 'once', 'monthly', 'quarterly', 'semiannual', 'yearly'];
const plusMonths = (from, n) => { const d = from ? new Date(`${from}T00:00:00Z`) : new Date(); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const today = () => new Date().toISOString().slice(0, 10);
const num = (v) => (v === '' || v == null ? null : Number(v));

export const DueBadge = ({ state }) => <span className={`badge due-${state}`}>{t(`due.st.${state}`)}</span>;
export const Warranty = ({ c }) => (
  <span className={`badge warranty-${c.warranty}`}>{c.warranty === 'none' ? t('ctr.noWarranty') : `${t(c.warranty === 'active' ? 'ctr.warrantyUntil' : 'ctr.warrantyEnded')} ${dateOnly(c.warranty_until)}`}</span>
);

// A contract: what was signed, until when it is covered, and how it is billed.
function ContractModal({ customerId, contract, deals, can, onClose, onSaved }) {
  const isNew = !contract.id;
  // The other side's legal details sit on the contract form, new or old, because the document is filled from them.
  // They belong to the customer's account, so changing them here changes them for every contract of that customer.
  const [party, setParty] = useState(null); // { kind, cr_number, tax_number, signatory, address }
  const [signedAlready, setSignedAlready] = useState(false);
  useEffect(() => {
    api(`/customers/${customerId}`).then((c) => setParty({ kind: c.kind, cr_number: c.cr_number || '', tax_number: c.tax_number || '', signatory: c.signatory || '', address: c.legal_address || c.address || '' })).catch(() => {});
  }, [customerId]);
  const [f, setF] = useState({
    title: contract.title || '', lead_id: contract.lead_id || '', value: contract.value ?? '', start_date: contract.start_date || (isNew ? today() : ''), end_date: contract.end_date || '',
    warranty_until: contract.warranty_until || '', status: contract.status || 'active', billing_cycle: contract.billing_cycle || 'none',
    billing_amount: contract.billing_amount ?? '', first_due: contract.first_due || '', notes: contract.notes || '',
    sign_date: contract.sign_date || (isNew ? today() : ''), sign_place: contract.sign_place || '', quote_id: contract.quote_id || '',
  });
  const [quotes, setQuotes] = useState([]);
  useEffect(() => { api(`/customers/${customerId}/quotes`).then(setQuotes).catch(() => {}); }, [customerId]);
  // Hand-set instalments: the unpaid ones are edited here as a list; paid ones are shown and left alone.
  const [rows, setRows] = useState(() => (contract.dues || []).filter((d) => d.manual && !d.voided).map((d) => ({ id: d.id, due_date: d.due_date, amount: d.amount, note: d.note || '', paid: d.state === 'paid' })));
  const [split, setSplit] = useState({ n: 2, every: 3 });
  const setRow = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const paidSum = rows.filter((r) => r.paid).reduce((n, r) => n + Number(r.amount), 0);
  const total = rows.reduce((n, r) => n + (Number(r.amount) || 0), 0);
  // Splits what is left of the contract value into equal instalments, the last one taking the rounding.
  const doSplit = () => {
    const left = Math.max(0, (Number(f.value) || 0) - paidSum); const n = Math.max(1, Math.min(60, Number(split.n) || 1));
    const each = Math.floor((left / n) * 100) / 100; const from = f.start_date || today();
    setRows([...rows.filter((r) => r.paid), ...Array.from({ length: n }, (_, i) => ({ due_date: plusMonths(from, i * (Number(split.every) || 0)), amount: i === n - 1 ? Math.round((left - each * (n - 1)) * 100) / 100 : each, note: '' }))]);
  };
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickDeal = (e) => { const d = deals.find((x) => x.id === e.target.value); setF({ ...f, lead_id: e.target.value, ...(d && isNew ? { title: f.title || d.title, value: f.value === '' ? Number(d.value) : f.value } : {}) }); };
  const custom = f.billing_cycle === 'custom';
  const billed = f.billing_cycle !== 'none' && !custom;
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, lead_id: f.lead_id || null, value: num(f.value) ?? 0, start_date: f.start_date || null, end_date: f.end_date || null, warranty_until: f.warranty_until || null,
      billing_amount: billed ? num(f.billing_amount) : null, first_due: billed ? f.first_due || null : null, notes: f.notes || null,
      sign_date: f.sign_date || null, sign_place: f.sign_place || null, quote_id: f.quote_id || null,
      ...(custom ? { schedule: rows.filter((r) => !r.paid).map((r) => ({ ...(r.id ? { id: r.id } : {}), due_date: r.due_date, amount: Number(r.amount), note: r.note || null })) } : {}) };
    try {
      if (party) await api(`/customers/${customerId}`, { method: 'PATCH', body: { cr_number: party.cr_number, tax_number: party.tax_number, signatory: party.signatory, address: party.address } });
      if (isNew) body.stage = signedAlready ? 'signed' : 'draft';
      await api(isNew ? `/customers/${customerId}/contracts` : `/contracts/${contract.id}`, { method: isNew ? 'POST' : 'PATCH', body }); onSaved();
    } catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('ctr.deleteConfirm'))) return;
    try { await api(`/contracts/${contract.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay top drawer-back">
      <form className="card modal side-panel" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{isNew ? t('ctr.new') : contract.title}</h2>
        {deals.length > 0 && (
          <label>{t('ctr.fromDeal')}
            <select value={f.lead_id} onChange={pickDeal}>
              <option value="">{t('ctr.noDeal')}</option>
              {deals.map((d) => <option key={d.id} value={d.id}>{d.title}{Number(d.value) > 0 ? ` · ${money(d.value)}` : ''}</option>)}
            </select>
          </label>
        )}
        <div className="row">
          <label>{t('ctr.title')}<input value={f.title} onChange={set('title')} required maxLength={160} placeholder={t('ctr.titleEx')} /></label>
          <label>{t('ctr.value')}<input type="number" dir="ltr" min="0" step="0.01" value={f.value} onChange={set('value')} /></label>
        </div>
        <div className="row">
          <label>{t('ctr.start')}<input type="date" value={f.start_date} onChange={set('start_date')} /></label>
          <label>{t('ctr.end')}<input type="date" value={f.end_date} onChange={set('end_date')} /></label>
          {!isNew && (
            <label>{t('team.status')}
              <select value={f.status} onChange={set('status')}>{['active', 'ended', 'cancelled'].map((k) => <option key={k} value={k}>{t(`ctr.st.${k}`)}</option>)}</select>
            </label>
          )}
        </div>

        <div className="form-section">{t('ctr.warranty')}</div>
        <div className="quick-row">
          <input type="date" value={f.warranty_until} onChange={set('warranty_until')} aria-label={t('ctr.warrantyDate')} />
          {[3, 6, 12, 24].map((m) => <button key={m} type="button" onClick={() => setF({ ...f, warranty_until: plusMonths(f.start_date, m) })}>{m} {t('ctr.months')}</button>)}
          <button type="button" onClick={() => setF({ ...f, warranty_until: '' })}>{t('ctr.noWarranty')}</button>
        </div>
        <p className="muted">{t('ctr.warrantyHelp')}</p>

        <div className="form-section">{t('ctr.billing')}</div>
        <div className="row">
          <label>{t('ctr.cycle')}
            <select value={f.billing_cycle} onChange={(e) => setF({ ...f, billing_cycle: e.target.value, first_due: f.first_due || f.start_date || today() })}>
              {CYCLES.map((k) => <option key={k} value={k}>{t(`ctr.cy.${k}`)}</option>)}
            </select>
          </label>
          {billed && <label>{t(f.billing_cycle === 'once' ? 'ctr.amount' : 'ctr.amountEach')}<input type="number" dir="ltr" min="0.01" step="0.01" value={f.billing_amount} onChange={set('billing_amount')} required /></label>}
          {billed && <label>{t(f.billing_cycle === 'once' ? 'ctr.dueOn' : 'ctr.firstDue')}<input type="date" value={f.first_due} onChange={set('first_due')} required /></label>}
        </div>
        {billed && <p className="muted">{t(f.billing_cycle === 'once' ? 'ctr.onceHelp' : 'ctr.cycleHelp')}</p>}
        {custom && (
          <div className="sched">
            <div className="sched-split">
              <span>{t('sch.split')}</span>
              <input type="number" dir="ltr" min="1" max="60" value={split.n} onChange={(e) => setSplit({ ...split, n: e.target.value })} aria-label={t('sch.count')} />
              <span>{t('sch.every')}</span>
              <input type="number" dir="ltr" min="0" max="24" value={split.every} onChange={(e) => setSplit({ ...split, every: e.target.value })} aria-label={t('sch.everyMonths')} />
              <span>{t('ctr.months')}</span>
              <button type="button" onClick={doSplit} disabled={!(Number(f.value) > 0)}>{t('sch.make')}</button>
            </div>
            {rows.map((r, i) => (r.paid ? (
              <div key={r.id} className="sched-row paid"><span>{dateOnly(r.due_date)}</span><span dir="ltr">{money(r.amount)}</span><span className="muted">{r.note}</span><DueBadge state="paid" /></div>
            ) : (
              <div key={r.id || `n${i}`} className="sched-row">
                <input type="date" value={r.due_date} onChange={(e) => setRow(i, 'due_date', e.target.value)} required aria-label={t('due.date')} />
                <input type="number" dir="ltr" min="0.01" step="0.01" value={r.amount} onChange={(e) => setRow(i, 'amount', e.target.value)} required placeholder={t('ctr.amount')} aria-label={t('ctr.amount')} />
                <input value={r.note} onChange={(e) => setRow(i, 'note', e.target.value)} maxLength={200} placeholder={t('sch.noteEx')} aria-label={t('due.what')} />
                <button type="button" className="danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('common.delete')}>✕</button>
              </div>
            )))}
            <div className="sched-foot">
              <button type="button" onClick={() => setRows([...rows, { due_date: rows.length ? plusMonths(rows[rows.length - 1].due_date, 1) : f.start_date || today(), amount: '', note: '' }])}>{t('sch.add')}</button>
              <span className={Number(f.value) > 0 && Math.abs(total - Number(f.value)) > 0.009 ? 'sched-total off' : 'sched-total'}>
                {t('sch.total')} <b dir="ltr">{money(total)}</b>{Number(f.value) > 0 && Math.abs(total - Number(f.value)) > 0.009 && <> · {t('sch.differs')} <span dir="ltr">{money(Number(f.value))}</span></>}
              </span>
            </div>
          </div>
        )}
        {party && (
          <>
            <div className="form-section">{t('cst.party')}</div>
            <div className="row">
              <label>{t('cust.cr')}<input dir="ltr" value={party.cr_number} onChange={(e) => setParty({ ...party, cr_number: e.target.value })} maxLength={60} required={isNew && party.kind === 'company'} /></label>
              <label>{t('cust.tax')}<input dir="ltr" value={party.tax_number} onChange={(e) => setParty({ ...party, tax_number: e.target.value })} maxLength={60} /></label>
            </div>
            <div className="row">
              <label>{t('cust.signatory')}<input value={party.signatory} onChange={(e) => setParty({ ...party, signatory: e.target.value })} maxLength={160} required={isNew} /></label>
              <label>{t('cust.legalAddress')}<input value={party.address} onChange={(e) => setParty({ ...party, address: e.target.value })} maxLength={300} required={isNew} /></label>
            </div>
          </>
        )}
        <div className="form-section">{t('cd.section')}</div>
        <div className="row">
          <label>{t('cd.signDate')}<input type="date" value={f.sign_date} onChange={set('sign_date')} /></label>
          <label>{t('cd.signPlace')}<input value={f.sign_place} onChange={set('sign_place')} maxLength={120} placeholder={t('cd.signPlaceEx')} /></label>
        </div>
        {quotes.length > 0 && (
          <label>{t('cd.quote')}
            <select value={f.quote_id} onChange={(e) => { const q = quotes.find((x) => x.id === e.target.value); setF({ ...f, quote_id: e.target.value, ...(q && f.value === '' ? { value: q.total } : {}) }); }}>
              <option value="">{t('cd.noQuote')}</option>
              {quotes.map((q) => <option key={q.id} value={q.id}>{q.ref || `#${q.seq}`} · {q.issue_date} · {money(q.total)} {q.currency}</option>)}
            </select>
          </label>
        )}
        <label>{t('con.notes')}<textarea rows="2" value={f.notes} onChange={set('notes')} /></label>
        {isNew && <label className="check"><input type="checkbox" checked={signedAlready} onChange={(e) => setSignedAlready(e.target.checked)} /><span>{t('cst.signedAlready')}<small className="muted">{t('cst.signedAlreadyHelp')}</small></span></label>}
        {error && <div className="error">{error}</div>}
        <div className="actions">
          <button className="primary">{t('common.save')}</button>
          <button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />
          {!isNew && can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
    </div>
  );
}

// The contract as a document, ready to print: everything is filled from the contract, the customer's account and the
// company's own wording. What is still missing shows as dotted gaps, and is listed above the page.
function ContractPrint({ id, onClose }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/contracts/${id}/doc`).then(setDoc).catch((e) => setError(e.message)); }, [id]);
  if (!doc) return <div className="overlay top"><div className="card modal small">{error ? <div className="error">{error}</div> : <p className="muted">{t('app.loading')}</p>}<div className="actions"><button type="button" onClick={onClose}>{t('common.close')}</button></div></div></div>;
  const template = contractTemplateOf(doc.template);
  const missing = [
    !doc.company.cr_number && t('cd.m.companyCr'), !doc.company.signatory && t('cd.m.companySign'),
    !doc.customer.cr_number && doc.customer.kind === 'company' && t('cd.m.clientCr'), !doc.customer.signatory && t('cd.m.clientSign'), !doc.customer.address && t('cd.m.clientAddress'),
    !doc.contract.start_date && t('cd.m.start'), !doc.contract.end_date && t('cd.m.end'), !doc.contract.sign_date && t('cd.m.signDate'), !doc.dues.length && t('cd.m.dues'),
    !doc.quote && /\{\{\s*quote_(number|date)\s*\}\}/.test(JSON.stringify(template)) && t('cd.m.quote'),
  ].filter(Boolean);
  const held = !['not_needed', 'approved'].includes(doc.contract.approval_state || 'not_needed'); // waiting for a manager: it can be read, not printed
  const page = <ContractDoc doc={doc} template={template} />;
  return (
    <div className="overlay top">
      {!held && createPortal(<div className="print-area">{page}</div>, document.body)}
      <div className="card modal large doc-preview" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        {held && <div className="ap-bar needed"><div><strong>{t('ap.printBlocked')}</strong><span>{t('cap.printHelp')}</span></div></div>}
        {missing.length > 0 && <div className="cd-missing"><strong>{t('cd.missing')}</strong> {missing.join('، ')}</div>}
        {!doc.template && <p className="muted cd-note">{t('cd.builtIn')}</p>}
        {page}
        <div className="actions"><button type="button" className="primary" onClick={() => printNamed(`${template.title || t('cd.title')} - ${doc.customer.name}${doc.contract.title ? ` - ${doc.contract.title}` : ''}`)} disabled={held} title={held ? t('ap.printBlocked') : undefined}>{t('cd.print')}</button><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </div>
  );
}

const METHODS = ['transfer', 'cash', 'cheque', 'card', 'wallet', 'other'];
const SLIP_MAX = 10 * 1024 * 1024;
const today10 = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// Marking a payment received: when, how, a note, and optionally the transfer slip. The slip is saved among the
// customer's documents and stays linked to the payment.
function PayDialog({ due, customerId, onClose, onDone }) {
  const [f, setF] = useState({ paid_at: today10(), method: 'transfer', note: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setError('');
    if (file && file.size > SLIP_MAX) return setError(t('pay.tooBig'));
    setBusy(true);
    try {
      let fileId = null;
      if (file) {
        const label = `${t('pay.slipLabel')} · ${money(due.amount)} · ${f.paid_at}`;
        fileId = (await upload(`/customers/${customerId}/files?${new URLSearchParams({ name: file.name, label })}`, file)).id;
      }
      await api(`/dues/${due.id}/pay`, { method: 'POST', body: { paid_at: f.paid_at || null, method: f.method, note: f.note.trim() || null, file_id: fileId } });
      onDone();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="overlay top" onClick={(e) => e.stopPropagation()}>
      <form className="card modal small" onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('pay.title')}</h2>
        <p className="pay-what"><b dir="ltr">{money(due.amount)}</b><span className="muted">{[due.customer_name, due.contract_title, dateOnly(due.due_date)].filter(Boolean).join(' · ')}</span></p>
        <div className="row">
          <label>{t('pay.date')}<input type="date" value={f.paid_at} max={today10()} onChange={(e) => setF({ ...f, paid_at: e.target.value })} required /></label>
          <label>{t('pay.method')}<select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{t(`pay.m.${m}`)}</option>)}</select></label>
        </div>
        <label>{t('pay.note')}<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} placeholder={t('pay.noteEx')} /></label>
        <label>{t('pay.slip')}<input type="file" accept="image/*,.pdf" onChange={(e) => { setFile(e.target.files[0] || null); setError(''); }} /><small className="muted">{t('pay.slipHelp')}</small></label>
        {error && <div className="error">{error}</div>}
        <div className="actions"><button className="primary" disabled={busy}>{busy ? t('lib.uploading') : t('pay.confirm')}</button><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </form>
    </div>
  );
}
const openSlip = (customerId, d) => (/\.(pdf|png|jpe?g|webp)$/i.test(d.receipt_name || '') ? blobUrl(`/customers/${customerId}/files/${d.receipt_file_id}`).then((u) => window.open(u, '_blank', 'noopener')) : download(`/customers/${customerId}/files/${d.receipt_file_id}`, d.receipt_name));

// One line per amount due, with the actions that fit its state.
function DueLine({ d, editable, onAct, customerId, onError }) {
  return (
    <div className={`due-line ${d.state}`}>
      <span className="due-date">{dateOnly(d.due_date)}</span>
      <span className="due-amt" dir="ltr">{money(d.amount)}</span>
      <DueBadge state={d.state} />
      <span className="muted due-note">{d.state === 'paid' ? [dateOnly(d.paid_at), d.paid_method && t(`pay.m.${d.paid_method}`), d.paid_note].filter(Boolean).join(' · ') : d.note}</span>
      {d.state === 'paid' && d.receipt_file_id && customerId && <button type="button" className="link slip-link" onClick={() => openSlip(customerId, d).catch((e) => onError?.(e.message))}>{t('pay.viewSlip')}</button>}
      {editable && (
        <span className="due-acts">
          {d.state === 'paid' ? <button type="button" className="link" onClick={() => onAct(d, 'unpay')}>{t('due.unpay')}</button>
            : d.state === 'void' ? <button type="button" className="link" onClick={() => onAct(d, 'restore')}>{t('due.restore')}</button>
            : <><button type="button" className="pay-btn" onClick={() => onAct(d, 'pay')}>{t('due.pay')}</button><button type="button" className="link" onClick={() => onAct(d, 'void')} title={t('due.voidHelp')}>{t('due.void')}</button></>}
        </span>
      )}
    </div>
  );
}

// The contracts of one customer, each with its cover and its amounts due.
export function Contracts({ customerId, deals, can, onChanged, onWon, leadId = null, startNew = false }) {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [all, setAll] = useState({});       // contract id → show every due, not only what matters now
  const [adding, setAdding] = useState(null); // contract id → { due_date, amount, note }
  const [printing, setPrinting] = useState(null); // contract id whose document is open
  const [paying, setPaying] = useState(null);     // the due being marked as received
  useEffect(() => { if (startNew) setEditing({ lead_id: leadId || '' }); }, [startNew]); // eslint-disable-line react-hooks/exhaustive-deps
  // Draft → sent → signed. Signing starts the payments; if the contract's deal is still open, offer to win it now.
  const moveStage = async (c, stage) => {
    try {
      setError('');
      const r = await api(`/contracts/${c.id}/stage`, { method: 'POST', body: { stage } });
      if (stage === 'signed' && r.lead_open && window.confirm(t('cst.winDeal'))) {
        const won = (await api('/pipeline')).stages.find((x) => x.kind === 'won');
        if (won) { await api(`/leads/${r.lead_id}`, { method: 'PATCH', body: { stage_id: won.id } }); pulseNow(); done(); onWon?.(); return; }
      }
      pulseNow(); done();
    } catch (err) { setError(err.message); }
  };
  const approval = async (c, action) => {
    let note = null;
    if (action === 'reject') { note = window.prompt(t('cap.why')); if (!note) return; }
    try { setError(''); await api(`/contracts/${c.id}/approval`, { method: 'POST', body: { action, note } }); pulseNow(); load(); } catch (err) { setError(err.message); }
  };
  const [error, setError] = useState('');
  const editable = can('leads.edit');
  const load = useCallback(() => api(`/customers/${customerId}/contracts`).then(setList).catch((e) => setError(e.message)), [customerId]);
  useEffect(() => { load(); }, [load]);
  const done = () => { load(); onChanged?.(); };
  const act = async (d, action) => {
    if (action === 'pay') return setPaying(d);
    try { setError(''); await api(`/dues/${d.id}/${action}`, { method: 'POST', body: {} }); done(); } catch (err) { setError(err.message); }
  };
  const addDue = async (e, id) => {
    e.preventDefault();
    try { await api(`/contracts/${id}/dues`, { method: 'POST', body: { due_date: adding.due_date, amount: Number(adding.amount), note: adding.note || null } }); setAdding(null); done(); } catch (err) { setError(err.message); }
  };
  if (!list) return error ? <p className="error">{error}</p> : <p className="muted">{t('app.loading')}</p>;
  const owed = list.filter((c) => c.stage === 'signed').flatMap((c) => c.dues).filter((d) => ['overdue', 'today'].includes(d.state)).reduce((n, d) => n + d.amount, 0);
  return (
    <>
      <div className="side-head">
        <h3>{t('ctr.heading')}{owed > 0 && <span className="badge due-overdue">{t('due.owedNow')} {money(owed)}</span>}</h3>
        {editable && <button type="button" onClick={() => setEditing({ lead_id: leadId || '' })}>{t('ctr.add')}</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {list.length === 0 && <p className="muted">{t('ctr.none')}</p>}
      {list.map((c) => {
        const open = c.dues.filter((d) => ['overdue', 'today', 'upcoming'].includes(d.state));
        const shown = all[c.id] ? c.dues : open.filter((d) => d.state !== 'upcoming').concat(open.filter((d) => d.state === 'upcoming').slice(0, c.billing_cycle === 'custom' ? 12 : 2));
        return (
          <div key={c.id} className={`contract ${c.status}${c.stage !== 'signed' ? ' unsigned' : ''}`}>
            <button type="button" className="contract-head" onClick={() => editable && setEditing(c)}>
              <span><strong>{c.title}</strong>{c.status !== 'active' && <span className="badge">{t(`ctr.st.${c.status}`)}</span>}<span className={`badge cst-${c.stage}`}>{t(`cst.${c.stage}`)}</span>
                <small className="muted">{[c.start_date && `${dateOnly(c.start_date)}${c.end_date ? ` ← ${dateOnly(c.end_date)}` : ''}`, c.billing_cycle !== 'none' && (c.billing_cycle === 'custom' ? `${c.dues.filter((x) => !x.voided).length} ${t('sch.payments')}` : `${t(`ctr.cy.${c.billing_cycle}`)} ${money(c.billing_amount)}`)].filter(Boolean).join(' · ')}</small></span>
              <span className="contract-end">{c.value > 0 && <b dir="ltr">{money(c.value)}</b>}<Warranty c={c} /></span>
            </button>
            {c.approval_state && c.approval_state !== 'not_needed' && (
              <div className={`ap-bar slim ${c.approval_state}`}>
                <div>
                  <strong>{t(`ap.s.${c.approval_state}`)}</strong>
                  <span>{c.approval_state === 'needed' ? t('cap.needHelp') : c.approval_state === 'pending' ? t('cap.waiting')
                    : c.approval_state === 'rejected' ? `${c.approval_by_name || ''}${c.approval_note ? `: ${c.approval_note}` : ''}` : c.approval_by_name || ''}</span>
                </div>
                {c.approval_state === 'pending' && c.can_approve && <><button type="button" className="primary" onClick={() => approval(c, 'approve')}>{t('ap.approve')}</button><button type="button" className="danger" onClick={() => approval(c, 'reject')}>{t('ap.reject')}</button></>}
                {['needed', 'rejected'].includes(c.approval_state) && editable && <button type="button" className="primary" onClick={() => approval(c, 'request')}>{t(c.approval_state === 'rejected' ? 'ap.askAgain' : 'ap.ask')}</button>}
              </div>
            )}
            {c.stage !== 'signed' && c.status === 'active' && (
              <div className="cst-bar">
                <span>{t(c.stage === 'draft' ? 'cst.draftHelp' : 'cst.sentHelp')}</span>
                {editable && ['not_needed', 'approved'].includes(c.approval_state || 'not_needed') && <span className="cst-acts">
                  {c.stage === 'draft' && <button type="button" onClick={() => moveStage(c, 'sent')}>{t('cst.markSent')}</button>}
                  {c.stage === 'sent' && <button type="button" className="link" onClick={() => moveStage(c, 'draft')}>{t('cst.backDraft')}</button>}
                  <button type="button" className="primary" onClick={() => moveStage(c, 'signed')}>{t('cst.markSigned')}</button>
                </span>}
              </div>
            )}
            {shown.map((d) => <DueLine key={d.id} d={c.stage === 'signed' ? d : { ...d, state: 'planned' }} editable={editable && c.stage === 'signed'} onAct={act} customerId={customerId} onError={setError} />)}
            <div className="contract-foot">
              <button type="button" className="link" onClick={() => setPrinting(c.id)}>{t('cd.open')}</button>
              {editable && c.stage === 'signed' && c.status === 'active' && !c.dues.some((x) => x.state === 'paid') && <button type="button" className="link" onClick={() => window.confirm(t('cst.unsignConfirm')) && moveStage(c, 'sent')}>{t('cst.unsign')}</button>}
              {c.dues.length > shown.length && <button type="button" className="link" onClick={() => setAll({ ...all, [c.id]: true })}>{t('due.showAll')} ({c.dues.length})</button>}
              {all[c.id] && <button type="button" className="link" onClick={() => setAll({ ...all, [c.id]: false })}>{t('due.showLess')}</button>}
              {editable && adding?.id !== c.id && <button type="button" className="link" onClick={() => setAdding({ id: c.id, due_date: today(), amount: '', note: '' })}>{t('due.add')}</button>}
            </div>
            {adding?.id === c.id && (
              <form className="due-add" onSubmit={(e) => addDue(e, c.id)}>
                <input type="date" value={adding.due_date} onChange={(e) => setAdding({ ...adding, due_date: e.target.value })} required aria-label={t('due.date')} />
                <input type="number" dir="ltr" min="0.01" step="0.01" placeholder={t('ctr.amount')} value={adding.amount} onChange={(e) => setAdding({ ...adding, amount: e.target.value })} required />
                <input placeholder={t('due.what')} value={adding.note} onChange={(e) => setAdding({ ...adding, note: e.target.value })} maxLength={200} />
                <button className="primary">{t('common.save')}</button><button type="button" onClick={() => setAdding(null)}>{t('common.close')}</button>
              </form>
            )}
          </div>
        );
      })}
      {printing && <ContractPrint id={printing} onClose={() => setPrinting(null)} />}
      {paying && <PayDialog due={paying} customerId={customerId} onClose={() => setPaying(null)} onDone={() => { setPaying(null); done(); }} />}
      {editing && <ContractModal customerId={customerId} contract={editing} deals={deals} can={can} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); done(); }} />}
    </>
  );
}

// Everything owed, across customers.
export function DuesView({ can, onOpenCustomer }) {
  const [state, setState] = useState('open');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(null); // the due being marked as received
  const load = useCallback(() => api(`/dues?state=${state}${search ? `&q=${encodeURIComponent(search)}` : ''}`).then(setData).catch((e) => setError(e.message)), [state, search]);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  const act = async (d, action) => {
    if (action === 'pay') return setPaying(d);
    try { setError(''); await api(`/dues/${d.id}/${action}`, { method: 'POST', body: {} }); load(); } catch (err) { setError(err.message); }
  };
  const editable = can('leads.edit');
  return (
    <>
      <div className="toolbar">
        <div className="seg" role="tablist">
          {['open', 'overdue', 'upcoming', 'paid'].map((k) => <button key={k} type="button" role="tab" aria-selected={state === k} className={state === k ? 'active' : ''} onClick={() => setState(k)}>{t(`due.f.${k}`)}</button>)}
        </div>
        <input className="search" placeholder={t('due.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {data && (
          <div className="pipe-stats">
            <span className="bad"><b>{money(data.totals.overdue)}</b> {t('due.lateTotal')} ({data.totals.overdue_count})</span>
            <span><b>{money(data.totals.next30)}</b> {t('due.next30')}</span>
          </div>
        )}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card table-wrap flush">
        <table className="hover">
          <thead><tr><th>{t('due.date')}</th><th>{t('cust.customer')}</th><th>{t('ctr.one')}</th><th>{t('ctr.amount')}</th><th>{t('team.status')}</th><th>{t('cust.owner')}</th><th /></tr></thead>
          <tbody>
            {(data?.items || []).map((d) => (
              <tr key={d.id} onClick={() => onOpenCustomer(d.customer_id)}>
                <td>{dateOnly(d.due_date)}</td>
                <td><strong>{d.customer_name}</strong></td>
                <td>{d.contract_title}{d.note && <div className="muted">{d.note}</div>}</td>
                <td dir="ltr" className="num">{money(d.amount)}</td>
                <td onClick={(e) => d.receipt_file_id && e.stopPropagation()}><DueBadge state={d.state} />{d.state === 'paid' && <div className="muted">{[dateOnly(d.paid_at), d.paid_method && t(`pay.m.${d.paid_method}`), d.paid_note].filter(Boolean).join(' · ')}
                  {d.receipt_file_id && <button type="button" className="link slip-link" onClick={() => openSlip(d.customer_id, d).catch((e) => setError(e.message))}>{t('pay.viewSlip')}</button>}</div>}</td>
                <td>{d.owner_name}</td>
                <td onClick={(e) => e.stopPropagation()}>{editable && (d.state === 'paid'
                  ? <button type="button" className="link" onClick={() => act(d, 'unpay')}>{t('due.unpay')}</button>
                  : <button type="button" className="pay-btn" onClick={() => act(d, 'pay')}>{t('due.pay')}</button>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <p className="muted pad">{t('due.none')}</p>}
      </div>
      {paying && <PayDialog due={paying} customerId={paying.customer_id} onClose={() => setPaying(null)} onDone={() => { setPaying(null); load(); }} />}
    </>
  );
}
