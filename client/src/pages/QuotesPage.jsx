import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money2 } from '../lib/i18n.js';
import QuoteModal from './QuoteModal.jsx';

function ProductModal({ product, onClose, onSaved }) {
  const isNew = !product.id;
  const [f, setF] = useState({ name: product.name || '', sku: product.sku || '', description: product.description || '', unit_price: product.unit_price ?? 0, is_active: product.is_active ?? true });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try { await api(isNew ? '/products' : `/products/${product.id}`, { method: isNew ? 'POST' : 'PATCH', body: { ...f, unit_price: Number(f.unit_price) || 0 } }); onSaved(); }
    catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('p.deleteConfirm'))) return;
    try { await api(`/products/${product.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay" onClick={onClose}>
      <form className="card modal small" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>{isNew ? t('p.new').replace('+ ', '') : product.name}</h2>
        <label>{t('p.name')}<input value={f.name} onChange={set('name')} required autoFocus /></label>
        <div className="row">
          <label>{t('p.sku')}<input dir="ltr" value={f.sku} onChange={set('sku')} /></label>
          <label>{t('p.price')}<input dir="ltr" type="number" min="0" step="0.01" value={f.unit_price} onChange={set('unit_price')} required /></label>
        </div>
        <label>{t('p.description')}<textarea rows="2" value={f.description} onChange={set('description')} /></label>
        <label className="check"><input type="checkbox" checked={f.is_active} onChange={set('is_active')} />{t('p.active')}</label>
        {error && <div className="error">{error}</div>}
        <div className="actions">
          <button className="primary">{t('common.save')}</button><button type="button" onClick={onClose}>{t('common.close')}</button>
          <div className="spacer" />{!isNew && <button type="button" className="danger" onClick={remove}>{t('common.delete')}</button>}
        </div>
      </form>
    </div>
  );
}

export default function QuotesPage({ can }) {
  const [view, setView] = useState('quotes');
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (search) p.set('q', search);
    if (view === 'quotes' && status) p.set('status', status);
    try { setRows(await api(`/${view}?${p}`)); setError(''); } catch (err) { setError(err.message); }
  }, [view, search, status]);
  useEffect(() => { setRows([]); }, [view]);
  useEffect(() => { const timer = setTimeout(load, search ? 250 : 0); return () => clearTimeout(timer); }, [load, search]);
  const done = () => { setEditing(null); load(); };

  return (
    <>
      <div className="toolbar">
        <div className="seg">
          <button className={view === 'quotes' ? 'active' : ''} onClick={() => setView('quotes')}>{t('q.quotes')}</button>
          <button className={view === 'products' ? 'active' : ''} onClick={() => setView('products')}>{t('q.products')}</button>
        </div>
        <input className="search" placeholder={view === 'quotes' ? t('con.search') : t('p.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {view === 'quotes' && (
          <select className="filter" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t('q.allStatuses')}</option>
            {['draft', 'sent', 'accepted', 'rejected'].map((s) => <option key={s} value={s}>{t(`q.status.${s}`)}</option>)}
          </select>
        )}
        <div className="spacer" />
        <span className="muted">{rows.length}</span>
        {view === 'products' && can('products.manage') && <button className="primary" onClick={() => setEditing({})}>{t('p.new')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card table-wrap flush">
        {view === 'quotes' ? (
          <table className="hover">
            <thead><tr><th>{t('q.number')}</th><th>{t('q.client')}</th><th>{t('q.issueDate')}</th><th>{t('q.validUntil')}</th><th>{t('q.total')}</th><th>{t('team.status')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setEditing(r)}>
                  <td><strong>#{r.seq}</strong></td><td>{r.contact_name}{r.company_name && <div className="muted">{r.company_name}</div>}</td>
                  <td dir="ltr" className="num">{r.issue_date}</td><td dir="ltr" className="num">{r.valid_until}</td>
                  <td className="num"><b>{money2(r.total)}</b> {r.currency}</td><td><span className={`badge q-${r.status}`}>{t(`q.status.${r.status}`)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className={can('products.manage') ? 'hover' : ''}>
            <thead><tr><th>{t('p.name')}</th><th>{t('p.sku')}</th><th>{t('p.price')}</th><th>{t('team.status')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => can('products.manage') && setEditing(r)}>
                  <td><strong>{r.name}</strong>{r.description && <div className="muted">{r.description}</div>}</td><td dir="ltr" className="num">{r.sku}</td>
                  <td className="num">{money2(r.unit_price)}</td><td><span className={`badge ${r.is_active ? 'active' : 'suspended'}`}>{r.is_active ? t('p.active') : t('p.inactive')}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length === 0 && <p className="muted pad">{view === 'quotes' ? t('q.empty') : t('p.empty')}</p>}
      </div>
      {editing && view === 'quotes' && <QuoteModal quote={editing} can={can} onClose={() => setEditing(null)} onSaved={done} />}
      {editing && view === 'products' && <ProductModal product={editing} onClose={() => setEditing(null)} onSaved={done} />}
    </>
  );
}
