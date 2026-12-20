import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useOnPulse } from '../lib/pulse.js';
import { t, money, dateOnly } from '../lib/i18n.js';
import { DuesView } from './Contracts.jsx';
import { CustomerModal } from './CustomersPage.jsx';

const STAGES = ['draft', 'sent', 'signed'];

// Picks who a new contract is for: any deal, at any stage. The contract is then written on that deal's account.
function PickDeal({ onPick, onClose }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (text.trim().length < 2) { setFound([]); return undefined; }
    const timer = setTimeout(() => api(`/leads?q=${encodeURIComponent(text.trim())}`).then((r) => setFound((r.leads || r).slice(0, 8))).catch((e) => setError(e.message)), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const pick = async (lead) => {
    try { const acc = await api(`/leads/${lead.id}/account`, { method: 'POST' }); onPick(acc.id, lead.id); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay">
      <div className="card modal small">
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('ctr.new')}</h2>
        <label>{t('cp.forWhom')}<input className="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('cp.findDeal')} autoFocus /></label>
        <div className="send-pick">
          {found.map((l) => <button key={l.id} type="button" className="send-found" onClick={() => pick(l)}><strong>{l.company || l.name}</strong><small className="muted">{[l.company ? l.name : null, l.title, l.stage_name].filter(Boolean).join(' · ')}</small></button>)}
          {text.trim().length >= 2 && found.length === 0 && <p className="muted">{t('cp.noDeal')}</p>}
        </div>
        {error && <div className="error">{error}</div>}
      </div>
    </div>
  );
}

// Contracts from the outside, the way quotes have their own screen: every contract, what is due, and what waits for approval.
export default function ContractsPage({ user, can, openChat }) {
  const [view, setView] = useState('contracts');
  const [stage, setStage] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const [open, setOpen] = useState(null);       // { id, startContract?, leadId? }: the account whose card is open
  const [picking, setPicking] = useState(false);
  const [meta, setMeta] = useState({ pipelines: [], users: [] });
  const [error, setError] = useState('');
  const load = useCallback(() => {
    const p = new URLSearchParams(); if (stage) p.set('stage', stage); if (search.trim()) p.set('q', search.trim());
    return api(`/contracts?${p}`).then(setData).catch((e) => setError(e.message));
  }, [stage, search]);
  const loadWaiting = useCallback(() => api('/contract-approvals').then(setWaiting).catch(() => {}), []);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  useEffect(() => { loadWaiting(); }, [loadWaiting]);
  useOnPulse('contract_approvals', loadWaiting);
  useEffect(() => { Promise.all([api('/pipelines'), api('/users').catch(() => [])]).then(([pl, us]) => setMeta({ pipelines: pl, users: us.users || us })).catch(() => {}); }, []);
  const refresh = () => { load(); loadWaiting(); };
  const modal = open && <CustomerModal id={open.id} startContract={open.startContract} startLead={open.leadId} pipelines={meta.pipelines} users={meta.users} user={user} can={can} openChat={openChat} onClose={() => { setOpen(null); refresh(); }} onChanged={refresh} />;
  const switcher = (
    <div className="seg view-switch" role="tablist">
      {['contracts', 'dues'].map((k) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'active' : ''} onClick={() => setView(k)}>{t(`cp.view.${k}`)}</button>)}
    </div>
  );
  if (view === 'dues') return <>{switcher}<DuesView key={open ? 'x' : 'y'} can={can} onOpenCustomer={(id) => setOpen({ id })} />{modal}</>;
  const rows = data?.contracts || [];
  const total = STAGES.reduce((n, k) => n + (data?.counts?.[k] || 0), 0);
  return (
    <>
      {switcher}
      {waiting.length > 0 && (
        <div className="card cap-waiting">
          <strong>{t('cap.mine')} ({waiting.length})</strong>
          {waiting.map((w) => (
            <button key={w.id} type="button" className="deal-line" onClick={() => setOpen({ id: w.customer_id })}>
              <span><strong>{w.title}</strong><small className="muted">{[w.customer_name, w.created_by_name].filter(Boolean).join(' · ')}</small></span>
              <span className="deal-line-end">{w.value > 0 && <b>{money(w.value)}</b>}<span className="badge ap-pending">{t('ap.s.pending')}</span></span>
            </button>
          ))}
        </div>
      )}
      <div className="toolbar">
        <input className="search" placeholder={t('cp.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="seg" role="tablist">
          <button type="button" className={stage === '' ? 'active' : ''} onClick={() => setStage('')}>{t('cp.all')}{data && <span className="seg-n">{total}</span>}</button>
          {STAGES.map((k) => <button key={k} type="button" className={stage === k ? 'active' : ''} onClick={() => setStage(k)}>{t(`cst.${k}`)}{data && <span className="seg-n">{data.counts[k] || 0}</span>}</button>)}
        </div>
        <div className="spacer" />
        {can('leads.edit') && <button className="primary" onClick={() => setPicking(true)}>{t('ctr.add')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      {data && rows.length === 0 && <div className="card lib-empty"><h3>{t(total ? 'cp.noMatch' : 'cp.emptyTitle')}</h3>{!total && <p className="muted">{t('cp.empty')}</p>}</div>}
      {rows.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>{t('cp.contract')}</th><th>{t('cp.client')}</th><th>{t('ctr.value')}</th><th>{t('cp.stage')}</th><th>{t('cp.period')}</th><th>{t('cp.by')}</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => setOpen({ id: c.customer_id })}>
                  <td><strong>{c.title}</strong>{c.status !== 'active' && <span className="badge">{t(`ctr.st.${c.status}`)}</span>}</td>
                  <td>{c.customer_name}{c.is_prospect && <small className="muted"> · {t('cp.prospect')}</small>}</td>
                  <td dir="ltr" className="num">{c.value > 0 ? money(c.value) : ''}</td>
                  <td><span className={`badge cst-${c.stage}`}>{t(`cst.${c.stage}`)}</span>
                    {c.approval_state === 'pending' && <span className="badge ap-pending">{t('ap.s.pending')}</span>}
                    {c.overdue > 0 && <span className="badge due-overdue">{t('cp.overdue')} {c.overdue}</span>}</td>
                  <td className="muted">{[c.start_date, c.end_date].filter(Boolean).map(dateOnly).join(' ← ')}</td>
                  <td className="muted">{c.created_by_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {picking && <PickDeal onClose={() => setPicking(false)} onPick={(id, leadId) => { setPicking(false); setOpen({ id, startContract: true, leadId }); }} />}
      {modal}
    </>
  );
}
