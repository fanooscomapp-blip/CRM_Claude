import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, dateOnly } from '../lib/i18n.js';

const CYCLES = ['none', 'once', 'monthly', 'quarterly', 'semiannual', 'yearly'];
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
  const [f, setF] = useState({
    title: contract.title || '', lead_id: contract.lead_id || '', value: contract.value ?? '', start_date: contract.start_date || (isNew ? today() : ''), end_date: contract.end_date || '',
    warranty_until: contract.warranty_until || '', status: contract.status || 'active', billing_cycle: contract.billing_cycle || 'none',
    billing_amount: contract.billing_amount ?? '', first_due: contract.first_due || '', notes: contract.notes || '',
  });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pickDeal = (e) => { const d = deals.find((x) => x.id === e.target.value); setF({ ...f, lead_id: e.target.value, ...(d && isNew ? { title: f.title || d.title, value: f.value === '' ? Number(d.value) : f.value } : {}) }); };
  const billed = f.billing_cycle !== 'none';
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, lead_id: f.lead_id || null, value: num(f.value) ?? 0, start_date: f.start_date || null, end_date: f.end_date || null, warranty_until: f.warranty_until || null,
      billing_amount: billed ? num(f.billing_amount) : null, first_due: billed ? f.first_due || null : null, notes: f.notes || null };
    try { await api(isNew ? `/customers/${customerId}/contracts` : `/contracts/${contract.id}`, { method: isNew ? 'POST' : 'PATCH', body }); onSaved(); } catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('ctr.deleteConfirm'))) return;
    try { await api(`/contracts/${contract.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay top">
      <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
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
        <label>{t('con.notes')}<textarea rows="2" value={f.notes} onChange={set('notes')} /></label>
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

// One line per amount due, with the actions that fit its state.
function DueLine({ d, editable, onAct }) {
  return (
    <div className={`due-line ${d.state}`}>
      <span className="due-date">{dateOnly(d.due_date)}</span>
      <span className="due-amt" dir="ltr">{money(d.amount)}</span>
      <DueBadge state={d.state} />
      <span className="muted due-note">{d.state === 'paid' ? [dateOnly(d.paid_at), d.paid_note].filter(Boolean).join(' · ') : d.note}</span>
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
export function Contracts({ customerId, deals, can, onChanged }) {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [all, setAll] = useState({});       // contract id → show every due, not only what matters now
  const [adding, setAdding] = useState(null); // contract id → { due_date, amount, note }
  const [error, setError] = useState('');
  const editable = can('leads.edit');
  const load = useCallback(() => api(`/customers/${customerId}/contracts`).then(setList).catch((e) => setError(e.message)), [customerId]);
  useEffect(() => { load(); }, [load]);
  const done = () => { load(); onChanged?.(); };
  const act = async (d, action) => {
    let body = {};
    if (action === 'pay') { const note = window.prompt(t('due.payNote'), ''); if (note === null) return; body = { note: note || null }; }
    try { setError(''); await api(`/dues/${d.id}/${action}`, { method: 'POST', body }); done(); } catch (err) { setError(err.message); }
  };
  const addDue = async (e, id) => {
    e.preventDefault();
    try { await api(`/contracts/${id}/dues`, { method: 'POST', body: { due_date: adding.due_date, amount: Number(adding.amount), note: adding.note || null } }); setAdding(null); done(); } catch (err) { setError(err.message); }
  };
  if (!list) return error ? <p className="error">{error}</p> : <p className="muted">{t('app.loading')}</p>;
  const owed = list.flatMap((c) => c.dues).filter((d) => ['overdue', 'today'].includes(d.state)).reduce((n, d) => n + d.amount, 0);
  return (
    <>
      <div className="side-head">
        <h3>{t('ctr.heading')}{owed > 0 && <span className="badge due-overdue">{t('due.owedNow')} {money(owed)}</span>}</h3>
        {editable && <button type="button" onClick={() => setEditing({})}>{t('ctr.add')}</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {list.length === 0 && <p className="muted">{t('ctr.none')}</p>}
      {list.map((c) => {
        const open = c.dues.filter((d) => ['overdue', 'today', 'upcoming'].includes(d.state));
        const shown = all[c.id] ? c.dues : open.filter((d) => d.state !== 'upcoming').concat(open.filter((d) => d.state === 'upcoming').slice(0, 2));
        return (
          <div key={c.id} className={`contract ${c.status}`}>
            <button type="button" className="contract-head" onClick={() => editable && setEditing(c)}>
              <span><strong>{c.title}</strong>{c.status !== 'active' && <span className="badge">{t(`ctr.st.${c.status}`)}</span>}
                <small className="muted">{[c.start_date && `${dateOnly(c.start_date)}${c.end_date ? ` ← ${dateOnly(c.end_date)}` : ''}`, c.billing_cycle !== 'none' && `${t(`ctr.cy.${c.billing_cycle}`)} ${money(c.billing_amount)}`].filter(Boolean).join(' · ')}</small></span>
              <span className="contract-end">{c.value > 0 && <b dir="ltr">{money(c.value)}</b>}<Warranty c={c} /></span>
            </button>
            {shown.map((d) => <DueLine key={d.id} d={d} editable={editable} onAct={act} />)}
            <div className="contract-foot">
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
  const load = useCallback(() => api(`/dues?state=${state}${search ? `&q=${encodeURIComponent(search)}` : ''}`).then(setData).catch((e) => setError(e.message)), [state, search]);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  const act = async (d, action) => {
    let body = {};
    if (action === 'pay') { const note = window.prompt(t('due.payNote'), ''); if (note === null) return; body = { note: note || null }; }
    try { setError(''); await api(`/dues/${d.id}/${action}`, { method: 'POST', body }); load(); } catch (err) { setError(err.message); }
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
                <td><DueBadge state={d.state} />{d.state === 'paid' && <div className="muted">{[dateOnly(d.paid_at), d.paid_note].filter(Boolean).join(' · ')}</div>}</td>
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
    </>
  );
}
