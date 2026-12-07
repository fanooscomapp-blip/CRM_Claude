import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money, initials } from '../lib/i18n.js';
import LeadModal from './LeadModal.jsx';
import CustomFields from './CustomFields.jsx';

function ContactModal({ contact, pipelines, users, user, can, openChat, onClose, onChanged }) {
  const isNew = !contact.id;
  const [form, setForm] = useState({
    name: contact.name || '', phone: contact.phone || '', email: contact.email || '', company: contact.company || '',
    position: contact.position || '', notes: contact.notes || '',
  });
  const [fields, setFields] = useState([]);
  const [custom, setCustom] = useState({});
  const [deals, setDeals] = useState([]);
  const [dealEditing, setDealEditing] = useState(null);
  const [made, setMade] = useState(false); // this contact (or their company) was just made a customer
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const editable = isNew ? can('leads.create') : can('leads.edit');

  const loadDeals = () => api(`/leads?contact_id=${contact.id}`).then(setDeals).catch((e) => setError(e.message));
  useEffect(() => {
    api('/custom-fields').then((all) => setFields(all.filter((f) => f.entity === 'contact'))).catch(() => {});
    if (isNew) return;
    loadDeals();
    api(`/contacts/${contact.id}`).then((c) => { setForm((f) => ({ ...f, notes: c.notes || '' })); setCustom(c.custom || {}); }).catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    try { await api(isNew ? '/contacts' : `/contacts/${contact.id}`, { method: isNew ? 'POST' : 'PATCH', body: { ...form, custom } }); onChanged(); onClose(); }
    catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('con.deleteConfirm'))) return;
    try { await api(`/contacts/${contact.id}`, { method: 'DELETE' }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };

  return (
    <div className="overlay">
      <div className={`card modal ${isNew ? '' : 'large'}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <div className={isNew ? '' : 'lead-layout'}>
          <form onSubmit={save}>
            <h2>{isNew ? t('con.new') : contact.name}</h2>
            <fieldset disabled={!editable}>
              <label>{t('lead.name')}<input value={form.name} onChange={set('name')} required /></label>
              <div className="row">
                <label>{t('lead.phone')}<input dir="ltr" value={form.phone} onChange={set('phone')} /></label>
                <label>{t('lead.email')}<input dir="ltr" value={form.email} onChange={set('email')} /></label>
              </div>
              <div className="row">
                <label>{t('lead.company')}<input value={form.company} onChange={set('company')} /></label>
                <label>{t('con.position')}<input value={form.position} onChange={set('position')} /></label>
              </div>
              <label>{t('con.notes')}<textarea rows="3" value={form.notes} onChange={set('notes')} /></label>
              <CustomFields fields={fields} values={custom} onChange={setCustom} />
            </fieldset>
            {error && <div className="error">{error}</div>}
            <div className="actions">
              {editable && <button className="primary">{t('common.save')}</button>}
              <button type="button" onClick={onClose}>{t('common.close')}</button>
              {!isNew && contact.phone && <button type="button" className="wa-button" onClick={() => openChat(contact.id).catch((err) => setError(err.message))}>{t('wa.openChat')}</button>}
              {!isNew && editable && <button type="button" onClick={() => api('/customers', { method: 'POST', body: { contact_id: contact.id } }).then(() => setMade(true)).catch((err) => setError(err.message))} disabled={made}>{made ? t('cust.made') : t('cust.make')}</button>}
              <div className="spacer" />
              {!isNew && can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
            </div>
          </form>
          {!isNew && (
            <div className="lead-side">
              <div className="side-head">
                <h3>{t('con.deals')}</h3>
                {can('leads.create') && <button type="button" onClick={() => setDealEditing({ contact_id: contact.id, name: contact.name })}>{t('con.newDeal')}</button>}
              </div>
              {deals.length === 0 && <p className="muted">{t('con.noDeals')}</p>}
              {deals.map((d) => (
                <button key={d.id} type="button" className="deal-line" onClick={() => setDealEditing(d)}>
                  <span><strong>{d.title}</strong><small className="muted">{d.owner_name || t('pipe.unassigned')}</small></span>
                  <span className="deal-line-end">
                    {Number(d.value) > 0 && <b>{money(d.value)}</b>}
                    <span className={`badge stage-${d.stage_kind}`}>{d.stage_name}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {dealEditing && (
        <div onClick={(e) => e.stopPropagation()}>
          <LeadModal lead={dealEditing} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat}
            onClose={() => { setDealEditing(null); loadDeals(); }} onSaved={() => { setDealEditing(null); loadDeals(); onChanged(); }} />
        </div>
      )}
    </div>
  );
}

function CompanyModal({ company, can, onClose, onChanged }) {
  const isNew = !company.id;
  const [form, setForm] = useState({ name: company.name || '', phone: company.phone || '', website: company.website || '', address: company.address || '', notes: company.notes || '' });
  const [people, setPeople] = useState([]);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  useEffect(() => { if (!isNew) api(`/contacts?company_id=${company.id}`).then(setPeople).catch(() => {}); }, []);

  const save = async (e) => {
    e.preventDefault();
    try { await api(isNew ? '/companies' : `/companies/${company.id}`, { method: isNew ? 'POST' : 'PATCH', body: form }); onChanged(); onClose(); }
    catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('co.deleteConfirm'))) return;
    try { await api(`/companies/${company.id}`, { method: 'DELETE' }); onChanged(); onClose(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay">
      <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{isNew ? t('co.new') : company.name}</h2>
        <label>{t('lead.company')}<input value={form.name} onChange={set('name')} required /></label>
        <div className="row">
          <label>{t('lead.phone')}<input dir="ltr" value={form.phone} onChange={set('phone')} /></label>
          <label>{t('co.website')}<input dir="ltr" value={form.website} onChange={set('website')} /></label>
        </div>
        <label>{t('co.address')}<input value={form.address} onChange={set('address')} /></label>
        <label>{t('con.notes')}<textarea rows="3" value={form.notes} onChange={set('notes')} /></label>
        {people.length > 0 && <p className="muted">{t('co.people')}: {people.map((p) => p.name).join('، ')}</p>}
        {error && <div className="error">{error}</div>}
        <div className="actions">
          {can(isNew ? 'leads.create' : 'leads.edit') && <button className="primary">{t('common.save')}</button>}
          <button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />
          {!isNew && can('leads.delete') && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
    </div>
  );
}

export default function ContactsPage({ user, can, openChat }) {
  const [view, setView] = useState('contacts');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [list, p, u] = await Promise.all([api(`/${view}${search ? `?q=${encodeURIComponent(search)}` : ''}`), api('/pipelines'), api('/users')]);
      setRows(list); setPipelines(p); setUsers(u); setError('');
    } catch (err) { setError(err.message); }
  }, [view, search]);
  useEffect(() => { setRows([]); }, [view]);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={view === 'contacts' ? 'active' : ''} onClick={() => setView('contacts')}>{t('con.contacts')}</button>
          <button className={view === 'companies' ? 'active' : ''} onClick={() => setView('companies')}>{t('con.companies')}</button>
        </div>
        <input className="search" placeholder={t('con.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="spacer" />
        <span className="muted">{rows.length}</span>
        {can('leads.create') && <button className="primary" onClick={() => setEditing({})}>{view === 'contacts' ? t('con.add') : t('con.addCompany')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card table-wrap flush">
        {view === 'contacts' ? (
          <table className="hover">
            <thead><tr><th>{t('lead.name')}</th><th>{t('lead.phone')}</th><th>{t('lead.email')}</th><th>{t('lead.company')}</th><th>{t('con.deals')}</th><th>{t('con.openValue')}</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} onClick={() => setEditing(c)}>
                  <td><span className="person"><span className="avatar small">{initials(c.name)}</span><strong>{c.name}</strong></span></td>
                  <td dir="ltr" className="num">{c.phone}</td><td dir="ltr" className="num">{c.email}</td><td>{c.company}</td>
                  <td>{c.deals}</td><td>{c.open_value > 0 ? money(c.open_value) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="hover">
            <thead><tr><th>{t('lead.company')}</th><th>{t('lead.phone')}</th><th>{t('co.website')}</th><th>{t('co.people')}</th><th>{t('con.deals')}</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} onClick={() => setEditing(c)}>
                  <td><strong>{c.name}</strong></td><td dir="ltr" className="num">{c.phone}</td><td dir="ltr" className="num">{c.website}</td><td>{c.contacts}</td><td>{c.deals}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length === 0 && <p className="muted pad">{view === 'contacts' ? t('con.empty') : t('co.empty')}</p>}
      </div>
      {editing && view === 'contacts' && <ContactModal contact={editing} pipelines={pipelines} users={users} user={user} can={can} openChat={openChat} onClose={() => setEditing(null)} onChanged={load} />}
      {editing && view === 'companies' && <CompanyModal company={editing} can={can} onClose={() => setEditing(null)} onChanged={load} />}
    </>
  );
}
