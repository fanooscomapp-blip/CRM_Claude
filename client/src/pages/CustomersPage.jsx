import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, dateOnly, dateTime, initials } from '../lib/i18n.js';
import LeadModal from './LeadModal.jsx';

const SYSTEM_TYPES = ['created', 'stage_change', 'owner_change', 'quote_created', 'quote_accepted'];

// One customer account: who they are, their people, every deal they ever had, and a single history across them.
function CustomerModal({ id, pipelines, users, user, can, openChat, onClose, onChanged }) {
  const [cu, setCu] = useState(null);
  const [notes, setNotes] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [dealEditing, setDealEditing] = useState(null);
  const [picking, setPicking] = useState(false); // choosing which person the new deal is for
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/customers/${id}`).then((c) => { setCu(c); setNotes(c.notes || ''); setOwnerId(c.owner_id || ''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    const body = { notes };
    if (can('leads.assign')) body.owner_id = ownerId || null;
    try { await api(`/customers/${id}`, { method: 'PATCH', body }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('cust.removeConfirm'))) return;
    try { await api(`/customers/${id}`, { method: 'DELETE' }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };
  const newDeal = (person) => { setPicking(false); setDealEditing({ contact_id: person.id, name: person.name }); };

  if (!cu) return <div className="overlay"><div className="card modal small">{error ? <div className="error">{error}</div> : <p className="muted">{t('app.loading')}</p>}<div className="actions"><button type="button" onClick={onClose}>{t('common.close')}</button></div></div></div>;
  const of = (kind) => cu.deals.filter((d) => d.stage_kind === kind);
  const sum = (list) => list.reduce((n, d) => n + Number(d.value), 0);
  const editable = can('leads.edit');
  return (
    <div className="overlay">
      <div className="card modal large" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <div className="lead-layout">
          <form onSubmit={save}>
            <h2>{cu.name}</h2>
            <p className="muted cust-sub"><span className={`badge cust-${cu.kind}`}>{t(`cust.kind.${cu.kind}`)}</span> {t('cust.since')} {dateOnly(cu.created_at)}</p>
            <ul className="stat-row cust-stats">
              <li><b>{money(sum(of('won')))}</b><span>{t('cust.wonValue')}</span></li>
              <li><b>{of('won').length}</b><span>{t('cust.wonDeals')}</span></li>
              <li><b>{of('open').length}</b><span>{t('cust.openDeals')}</span></li>
            </ul>
            {(cu.phone || cu.email || cu.website || cu.address) && (
              <p className="cust-info">
                {cu.phone && <span dir="ltr">{cu.phone}</span>}{cu.email && <span dir="ltr">{cu.email}</span>}
                {cu.website && <span dir="ltr">{cu.website}</span>}{cu.address && <span>{cu.address}</span>}
              </p>
            )}
            <div className="form-section">{t('cust.people')}</div>
            {cu.contacts.map((p) => (
              <div key={p.id} className="cust-person">
                <span className="person"><span className="avatar small">{initials(p.name)}</span><span><strong>{p.name}</strong>{p.position && <small className="muted"> · {p.position}</small>}</span></span>
                <span className="cust-person-end">
                  {p.phone && <span dir="ltr" className="num muted">{p.phone}</span>}
                  {p.phone && openChat && <button type="button" className="wa-button" onClick={() => openChat(p.id).catch((err) => setError(err.message))}>{t('lead.chat')}</button>}
                </span>
              </div>
            ))}
            <fieldset disabled={!editable}>
              {can('leads.assign') && (
                <label>{t('cust.owner')}
                  <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                    <option value="">{t('pipe.unassigned')}</option>
                    {users.filter((u) => u.is_active && u.assignable).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
              )}
              <label>{t('con.notes')}<textarea rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
            </fieldset>
            {error && <div className="error">{error}</div>}
            <div className="actions">
              {editable && <button className="primary">{t('common.save')}</button>}
              <button type="button" onClick={onClose}>{t('common.close')}</button>
              <div className="spacer" />
              {can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('cust.remove')}</button>}
            </div>
          </form>

          <div className="lead-side">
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

            <div className="side-head spaced-top"><h3>{t('cust.history')}</h3></div>
            {cu.history.length === 0 && <p className="muted">{t('cust.noHistory')}</p>}
            <div className="timeline tall">
              {cu.history.map((a) => (
                <div key={a.id} className={`note ${SYSTEM_TYPES.includes(a.type) ? 'system' : ''}`}>
                  <div><span className="tag">{t(`act.${a.type}`)}</span> {a.body}</div>
                  <div className="muted">{a.lead_title} · {a.user_name} · {dateTime(a.created_at)}</div>
                </div>
              ))}
            </div>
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
            <th>{t('cust.wonValue')}</th><th>{t('cust.openDeals')}</th><th>{t('cust.lastWon')}</th>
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
                <td>{c.last_won_at ? dateOnly(c.last_won_at) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted pad">{t('cust.empty')}</p>}
      </div>
      {openId && <CustomerModal id={openId} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat} onClose={() => setOpenId(null)} onChanged={load} />}
    </>
  );
}
