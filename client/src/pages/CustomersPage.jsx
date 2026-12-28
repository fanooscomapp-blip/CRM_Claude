import { useCallback, useEffect, useRef, useState } from 'react';
import { api, blobUrl, download, upload } from '../lib/api.js';
import { t, money, dateOnly, dateTime, initials } from '../lib/i18n.js';
import LeadModal from './LeadModal.jsx';
import { Contracts } from './Contracts.jsx';

const SYSTEM_TYPES = ['created', 'stage_change', 'owner_change', 'quote_created', 'quote_accepted', 'quote_approval'];

const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// The account's documents: the register, the tax card, signed contracts. Pictures and PDFs open in a new tab,
// anything else downloads.
export function Files({ customerId, editable, onCount }) {
  const [files, setFiles] = useState([]);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const base = `/customers/${customerId}/files`;
  const load = useCallback(() => api(base).then((list) => { setFiles(list); onCount?.(list.length); }).catch((e) => setError(e.message)), [base]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const add = async (list) => {
    setBusy(true); setError('');
    try {
      for (const f of list) {
        if (f.size > 10 * 1024 * 1024) throw new Error(`${f.name}: ${t('files.tooBig')}`);
        await upload(`${base}?name=${encodeURIComponent(f.name)}${label.trim() ? `&label=${encodeURIComponent(label.trim())}` : ''}`, f);
      }
      setLabel('');
    } catch (err) { setError(err.message); } finally { setBusy(false); if (input.current) input.current.value = ''; load(); }
  };
  const open = (f) => (f.mime === 'application/octet-stream' ? download(`${base}/${f.id}`, f.name) : blobUrl(`${base}/${f.id}`).then((u) => window.open(u, '_blank', 'noopener'))).catch((e) => setError(e.message));
  const remove = async (f) => {
    if (!window.confirm(`${t('common.delete')}: ${f.label || f.name}?`)) return;
    try { await api(`${base}/${f.id}`, { method: 'DELETE' }); load(); } catch (err) { setError(err.message); }
  };
  return (
    <>
      <div className="side-head"><h3>{t('files.title')}{files.length > 0 && <span className="muted"> · {files.length}</span>}</h3></div>
      {editable && (
        <div className="file-add">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('files.label')} maxLength={120} aria-label={t('files.label')} />
          <input ref={input} type="file" multiple hidden onChange={(e) => add([...e.target.files])} />
          <button type="button" onClick={() => input.current.click()} disabled={busy}>{busy ? t('files.sending') : t('files.attach')}</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {files.length === 0 && <p className="muted">{t('files.none')}</p>}
      {files.map((f) => (
        <div key={f.id} className="file-line">
          <button type="button" className="file-open" onClick={() => open(f)}>
            <span className="file-kind">{f.mime === 'application/pdf' ? 'PDF' : f.mime.startsWith('image/') ? 'IMG' : (f.name.split('.').pop() || '').slice(0, 4).toUpperCase() || 'FILE'}</span>
            <span><strong>{f.label || f.name}</strong><small className="muted">{[f.label ? f.name : null, fileSize(f.size), f.by_name, dateOnly(f.created_at)].filter(Boolean).join(' · ')}</small></span>
          </button>
          {editable && <button type="button" className="link danger-text" onClick={() => remove(f)} aria-label={t('common.delete')}>✕</button>}
        </div>
      ))}
    </>
  );
}

// One customer account: who they are, their people, every deal they ever had, and a single history across them.
export function CustomerModal({ id, pipelines, users, user, can, openChat, onClose, onChanged, startContract = false, startLead = null }) {
  const [cu, setCu] = useState(null);
  const [notes, setNotes] = useState('');
  const [legal, setLegal] = useState({ cr_number: '', tax_number: '', signatory: '', liaison_name: '', liaison_phone: '', liaison_email: '' }); // what a contract prints about them
  const [ownerId, setOwnerId] = useState('');
  const [base, setBase] = useState({ name: '', website: '', address: '' }); // the company itself; a person has only the address
  const [person, setPerson] = useState(null); // the person being edited or added: { id?, name, position, phone, email }
  const [personBusy, setPersonBusy] = useState(false);
  const [dealEditing, setDealEditing] = useState(null);
  const [picking, setPicking] = useState(false); // choosing which person the new deal is for
  const [side, setSide] = useState('contracts');
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState(0); // counts loads: what the form held right after the last one is what counts as saved
  const load = useCallback(() => api(`/customers/${id}`).then((c) => { setCu(c); setNotes(c.notes || ''); setOwnerId(c.owner_id || ''); setBase({ name: c.name || '', website: c.website || '', address: c.legal_address || c.address || '' }); setLegal({ cr_number: c.cr_number || '', tax_number: c.tax_number || '', signatory: c.signatory || '', liaison_name: c.liaison_name || '', liaison_phone: c.liaison_phone || '', liaison_email: c.liaison_email || '' }); setFresh((n) => n + 1); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    const body = { notes, ...legal, address: base.address };
    if (cu.kind === 'company') { body.name = base.name; body.website = base.website; }
    if (can('leads.assign')) body.owner_id = ownerId || null;
    try { await api(`/customers/${id}`, { method: 'PATCH', body }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('cust.removeConfirm'))) return;
    try { await api(`/customers/${id}`, { method: 'DELETE' }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };
  // People are saved one at a time, straight away: they are records of their own, shared with every deal.
  const savePerson = async () => {
    if (!person.name.trim()) return;
    setPersonBusy(true); setError('');
    const fields = { name: person.name.trim(), position: person.position.trim() || null, phone: person.phone.trim() || null, email: person.email.trim() || null };
    try {
      if (person.id) await api(`/contacts/${person.id}`, { method: 'PATCH', body: fields });
      else await api('/contacts', { method: 'POST', body: { ...fields, company: cu.name } });
      // Only the list of people is refreshed: whatever is typed but not yet saved in the rest of the form stays.
      const fresh = await api(`/customers/${id}`); setCu((prev) => ({ ...prev, contacts: fresh.contacts })); setPerson(null); onChanged();
    } catch (err) { setError(err.message); } finally { setPersonBusy(false); }
  };
  const pickLiaison = (pid) => { const p = cu.contacts.find((x) => x.id === pid); if (p) setLegal({ ...legal, liaison_name: p.name || '', liaison_phone: p.phone || '', liaison_email: p.email || '' }); };
  const newDeal = (who) => { setPicking(false); setDealEditing({ contact_id: who.id, name: who.name }); };

  // The account opens as a panel from the side, like a deal. A click outside it or Esc closes it - unless something
  // typed in the form is not saved yet: then it stays and says so.
  const root = useRef(null);
  const saved = useRef({ at: -1, text: '' });
  const now = JSON.stringify([notes, legal, ownerId, base]);
  if (saved.current.at !== fresh) saved.current = { at: fresh, text: now };
  const dirty = can('leads.edit') && (now !== saved.current.text || Boolean(person));
  const [unsaved, setUnsaved] = useState(false);
  const leave = () => { if (dirty) setUnsaved(true); else onClose(); };
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && root.current && !root.current.querySelector('.overlay')) leave(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  });

  if (!cu) return <div className="overlay"><div className="card modal small">{error ? <div className="error">{error}</div> : <p className="muted">{t('app.loading')}</p>}<div className="actions"><button type="button" onClick={onClose}>{t('common.close')}</button></div></div></div>;
  const of = (kind) => cu.deals.filter((d) => d.stage_kind === kind);
  const sum = (list) => list.reduce((n, d) => n + Number(d.value), 0);
  const editable = can('leads.edit');
  return (
    <div className="overlay drawer-back" ref={root} onMouseDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div className="card modal large lead-drawer cust-drawer" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x phone-only" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <header className="drawer-head">
          <h2>{cu.name}</h2>
          <span className={`badge cust-${cu.kind}`}>{t(`cust.kind.${cu.kind}`)}</span>
          <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </header>
        <div className="lead-layout">
          <form onSubmit={save}>
            <h2 className="phone-only">{cu.name}</h2>
            <p className="muted cust-sub"><span className={`badge cust-${cu.kind}`}>{t(`cust.kind.${cu.kind}`)}</span> {t('cust.since')} {dateOnly(cu.created_at)}</p>
            <ul className="stat-row cust-stats">
              <li><b>{money(sum(of('won')))}</b><span>{t('cust.wonValue')}</span></li>
              <li><b>{of('won').length}</b><span>{t('cust.wonDeals')}</span></li>
              <li><b>{of('open').length}</b><span>{t('cust.openDeals')}</span></li>
            </ul>
            <fieldset disabled={!editable} className="cust-base">
              {cu.kind === 'company' && (
                <div className="row">
                  <label>{t('cust.companyName')}<input value={base.name} onChange={(e) => setBase({ ...base, name: e.target.value })} maxLength={160} required /></label>
                  <label>{t('cust.website')}<input dir="ltr" value={base.website} onChange={(e) => setBase({ ...base, website: e.target.value })} maxLength={200} /></label>
                </div>
              )}
              <label>{t('cust.legalAddress')}<input value={base.address} onChange={(e) => setBase({ ...base, address: e.target.value })} maxLength={300} /></label>
            </fieldset>
            <div className="form-section cust-people-head"><span>{t('cust.people')}</span>
              {editable && cu.kind === 'company' && !person && <button type="button" className="link" onClick={() => setPerson({ name: '', position: '', phone: '', email: '' })}>{t('cust.addPerson')}</button>}
            </div>
            {cu.contacts.map((p) => (person?.id === p.id ? null : (
              <div key={p.id} className="cust-person">
                <span className="person"><span className="avatar small">{initials(p.name)}</span><span><strong>{p.name}</strong>{p.position && <small className="muted"> · {p.position}</small>}
                  <small className="muted cust-person-contact">{[p.phone, p.email].filter(Boolean).map((v) => <bdi key={v} dir="ltr">{v}</bdi>)}</small></span></span>
                <span className="cust-person-end">
                  {p.phone && openChat && <button type="button" className="wa-button" onClick={() => openChat(p.id).catch((err) => setError(err.message))}>{t('lead.chat')}</button>}
                  {editable && <button type="button" onClick={() => setPerson({ id: p.id, name: p.name || '', position: p.position || '', phone: p.phone || '', email: p.email || '' })}>{t('lib.editBtn')}</button>}
                </span>
              </div>
            )))}
            {person && (
              <div className="cust-person-edit">
                <div className="row">
                  <label>{t('cust.liaisonName')}<input value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} maxLength={160} autoFocus /></label>
                  <label>{t('cust.position')}<input value={person.position} onChange={(e) => setPerson({ ...person, position: e.target.value })} maxLength={120} /></label>
                </div>
                <div className="row">
                  <label>{t('cust.liaisonPhone')}<input dir="ltr" value={person.phone} onChange={(e) => setPerson({ ...person, phone: e.target.value })} maxLength={40} /></label>
                  <label>{t('cust.liaisonEmail')}<input dir="ltr" type="email" value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} maxLength={160} /></label>
                </div>
                <div className="actions">
                  <button type="button" className="primary" onClick={savePerson} disabled={personBusy || !person.name.trim()}>{person.id ? t('cust.savePerson') : t('cust.addPersonDo')}</button>
                  <button type="button" onClick={() => setPerson(null)}>{t('common.close')}</button>
                </div>
              </div>
            )}
            <fieldset disabled={!editable}>
              {can('leads.assign') && (
                <label>{t('cust.owner')}
                  <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                    <option value="">{t('pipe.unassigned')}</option>
                    {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
              )}
              <div className="form-section">{t('cust.legal')}</div>
              <div className="row">
                <label>{t('cust.cr')}<input dir="ltr" value={legal.cr_number} onChange={(e) => setLegal({ ...legal, cr_number: e.target.value })} maxLength={60} disabled={!editable} /></label>
                <label>{t('cust.tax')}<input dir="ltr" value={legal.tax_number} onChange={(e) => setLegal({ ...legal, tax_number: e.target.value })} maxLength={60} disabled={!editable} /></label>
              </div>
              <label>{t('cust.signatory')}<input value={legal.signatory} onChange={(e) => setLegal({ ...legal, signatory: e.target.value })} maxLength={160} disabled={!editable} /></label>
              <div className="form-section">{t('cust.liaison')}</div>
              <p className="muted cust-hint">{t('cust.liaisonHelp')}</p>
              {cu.contacts.length > 0 && (
                <label>{t('cust.liaisonPick')}
                  <select value="" onChange={(e) => pickLiaison(e.target.value)}>
                    <option value="">{t('cust.liaisonPickNone')}</option>
                    {cu.contacts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              <label>{t('cust.liaisonName')}<input value={legal.liaison_name} onChange={(e) => setLegal({ ...legal, liaison_name: e.target.value })} maxLength={160} disabled={!editable} /></label>
              <div className="row">
                <label>{t('cust.liaisonPhone')}<input dir="ltr" value={legal.liaison_phone} onChange={(e) => setLegal({ ...legal, liaison_phone: e.target.value })} maxLength={40} disabled={!editable} /></label>
                <label>{t('cust.liaisonEmail')}<input dir="ltr" type="email" value={legal.liaison_email} onChange={(e) => setLegal({ ...legal, liaison_email: e.target.value })} maxLength={200} disabled={!editable} /></label>
              </div>
              <label>{t('con.notes')}<textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
            </fieldset>
            {error && <div className="error">{error}</div>}
            <div className="actions">
              {unsaved && dirty && <div className="unsaved-note" role="alert">{t('lead.unsaved')}</div>}
              {editable && <button className="primary">{t('common.save')}</button>}
              <button type="button" className={unsaved && dirty ? 'drawer-close show' : 'drawer-close'} onClick={onClose}>{unsaved && dirty ? t('lead.discard') : t('common.close')}</button>
              <div className="spacer" />
              {can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('cust.remove')}</button>}
            </div>
          </form>

          <div className="lead-side">
            <div className="seg side-tabs" role="tablist">
              {['contracts', 'deals', 'files', 'history'].map((k) => <button key={k} type="button" role="tab" aria-selected={side === k} className={side === k ? 'active' : ''} onClick={() => setSide(k)}>{t(`cust.tab.${k}`)}</button>)}
            </div>
            {side === 'contracts' && <Contracts customerId={id} deals={startLead ? cu.deals.filter((d) => d.kind === 'won' || d.id === startLead) : of('won')} can={can} onChanged={() => { load(); onChanged(); }} startNew={startContract} leadId={startLead} />}
            {side === 'deals' && <>
            <div className="side-head">
              <h3>{t('cust.deals')}</h3>
              {can('leads.create') && cu.contacts.length > 0 && (
                <button type="button" onClick={() => (cu.contacts.length === 1 ? newDeal(cu.contacts[0]) : setPicking(!picking))}>{t('con.newDeal')}</button>
              )}
            </div>
            {picking && (
              <div className="cust-pick">
                <span className="muted">{t('cust.pickPerson')}</span>
                {cu.contacts.map((p) => <button key={p.id} type="button" onClick={() => newDeal(p)}>{p.name}</button>)}
              </div>
            )}
            {cu.deals.length === 0 && <p className="muted">{t('con.noDeals')}</p>}
            {['open', 'won', 'lost'].map((kind) => of(kind).length > 0 && (
              <div key={kind}>
                <div className="cust-group">{t(`leads.st.${kind}`)} · {of(kind).length}</div>
                {of(kind).map((d) => (
                  <button key={d.id} type="button" className="deal-line" onClick={() => setDealEditing(d)}>
                    <span><strong>{d.title}</strong><small className="muted">{[cu.kind === 'company' ? d.name : null, d.owner_name, d.closed_at ? dateOnly(d.closed_at) : null].filter(Boolean).join(' · ')}</small></span>
                    <span className="deal-line-end">
                      {Number(d.value) > 0 && <b>{money(d.value)}</b>}
                      <span className={`badge stage-${d.stage_kind}`}>{d.stage_name}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))}

            </>}
            {side === 'files' && <Files customerId={id} editable={editable} />}
            {side === 'history' && <>
            <div className="side-head"><h3>{t('cust.history')}</h3></div>
            {cu.history.length === 0 && <p className="muted">{t('cust.noHistory')}</p>}
            <div className="timeline tall">
              {cu.history.map((a) => (
                <div key={a.id} className={`note ${SYSTEM_TYPES.includes(a.type) ? 'system' : ''}`}>
                  <div><span className="tag">{t(`act.${a.type}`)}</span> {a.body}</div>
                  <div className="muted">{a.lead_title} · {a.user_name} · {dateTime(a.created_at)}</div>
                </div>
              ))}
            </div>
            </>}
          </div>
        </div>
      </div>
      {dealEditing && (
        <div onClick={(e) => e.stopPropagation()}>
          <LeadModal lead={dealEditing} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat}
            onClose={() => { setDealEditing(null); load(); }} onSaved={() => { setDealEditing(null); load(); onChanged(); }} />
        </div>
      )}
    </div>
  );
}

export default function CustomersPage({ user, can, openChat }) {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [pipelines, setPipelines] = useState([]);
  const [users, setUsers] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [list, p, u] = await Promise.all([api(`/customers${search ? `?q=${encodeURIComponent(search)}` : ''}`), api('/pipelines'), api('/users')]);
      setRows(list); setPipelines(p); setUsers(u); setError('');
    } catch (err) { setError(err.message); }
  }, [search]);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  const total = rows.reduce((n, c) => n + Number(c.won_value), 0);

  const modal = openId && <CustomerModal id={openId} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat} onClose={() => setOpenId(null)} onChanged={load} />;

  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder={t('cust.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="pipe-stats">
          <span><b>{rows.length}</b> {t('cust.count')}</span>
          <span className="good"><b>{money(total)}</b> {t('cust.wonValue')}</span>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card table-wrap flush">
        <table className="hover">
          <thead><tr>
            <th>{t('cust.customer')}</th><th>{t('lead.phone')}</th><th>{t('cust.owner')}</th><th>{t('cust.wonDeals')}</th>
            <th>{t('cust.wonValue')}</th><th>{t('cust.openDeals')}</th><th>{t('due.col')}</th><th>{t('cust.lastWon')}</th>
          </tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} onClick={() => setOpenId(c.id)}>
                <td><span className="person"><span className="avatar small">{initials(c.name)}</span><span><strong>{c.name}</strong> <span className={`badge cust-${c.kind}`}>{t(`cust.kind.${c.kind}`)}</span></span></span></td>
                <td dir="ltr" className="num">{c.phone}</td>
                <td>{c.owner_name || t('pipe.unassigned')}</td>
                <td>{c.won_deals}</td>
                <td>{c.won_value > 0 ? money(c.won_value) : ''}</td>
                <td>{c.open_deals > 0 ? `${c.open_deals} · ${money(c.open_value)}` : ''}</td>
                <td>{c.due_now > 0 ? <span className="badge due-overdue">{money(c.due_now)}</span> : c.next_due ? <span className="muted">{dateOnly(c.next_due)}</span> : ''}</td>
                <td>{c.last_won_at ? dateOnly(c.last_won_at) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted pad">{t('cust.empty')}</p>}
      </div>
      {modal}
    </>
  );
}
