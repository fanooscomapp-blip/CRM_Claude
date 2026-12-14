import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, money2, dateOnly } from '../lib/i18n.js';
import QuoteModal from './QuoteModal.jsx';

const FEATURE = { name: '', name_en: '', description: '', description_en: '' };
// A product in two languages, with the features that print on quotes. The list price is only a starting point:
// the real price, quantity and unit are set per client on each quote.
function ProductModal({ product, onClose, onSaved, onClone }) {
  const isNew = !product.id;
  const [f, setF] = useState({ name: product.name || '', name_en: product.name_en || '', sku: product.sku || '', description: product.description || '', description_en: product.description_en || '',
    unit_price: product.unit_price ?? 0, is_active: product.is_active ?? true, billing: product.billing || 'recurring', features: product.features || [] });
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setFeat = (i, k) => (e) => setF({ ...f, features: f.features.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
  const move = (i, d) => { const next = [...f.features]; const j = i + d; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; setF({ ...f, features: next }); };
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, unit_price: Number(f.unit_price) || 0, features: f.features.filter((x) => x.name.trim() || x.name_en.trim()) };
    try { await api(isNew ? '/products' : `/products/${product.id}`, { method: isNew ? 'POST' : 'PATCH', body }); onSaved(); }
    catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('p.deleteConfirm'))) return;
    try { await api(`/products/${product.id}`, { method: 'DELETE' }); onSaved(); } catch (err) { setError(err.message); }
  };
  return (
    <div className="overlay">
      <form className="card modal wide" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{isNew ? t('p.new').replace('+ ', '') : product.name}</h2>
        <div className="row">
          <label>{t('p.nameAr')}<input dir="rtl" value={f.name} onChange={set('name')} required autoFocus /></label>
          <label>{t('p.nameEn')}<input dir="ltr" value={f.name_en} onChange={set('name_en')} /></label>
        </div>
        <div className="row">
          <label>{t('p.descAr')}<textarea dir="rtl" rows="2" value={f.description} onChange={set('description')} /></label>
          <label>{t('p.descEn')}<textarea dir="ltr" rows="2" value={f.description_en} onChange={set('description_en')} /></label>
        </div>
        <div className="row">
          <label>{t('p.sku')}<input dir="ltr" value={f.sku} onChange={set('sku')} /></label>
          <label>{t('p.price')}<input dir="ltr" type="number" min="0" step="0.01" value={f.unit_price} onChange={set('unit_price')} required /></label>
          <label>{t('p.billing')}<select value={f.billing} onChange={set('billing')}><option value="recurring">{t('q.recurring')}</option><option value="one_time">{t('q.one_time')}</option></select></label>
        </div>
        <h3>{t('p.features')}</h3>
        <p className="muted">{t('p.featuresHelp')}</p>
        {f.features.length === 0 && <p className="muted">{t('p.noFeatures')}</p>}
        <ol className="feat-list">
          {f.features.map((x, i) => (
            <li key={i}>
              <div className="feat-fields">
                <input dir="rtl" value={x.name} onChange={setFeat(i, 'name')} placeholder={t('p.nameAr')} aria-label={t('p.nameAr')} maxLength={200} />
                <input dir="ltr" value={x.name_en} onChange={setFeat(i, 'name_en')} placeholder={t('p.nameEn')} aria-label={t('p.nameEn')} maxLength={200} />
                <textarea dir="rtl" rows="2" value={x.description} onChange={setFeat(i, 'description')} placeholder={t('p.descAr')} aria-label={t('p.descAr')} maxLength={1000} />
                <textarea dir="ltr" rows="2" value={x.description_en} onChange={setFeat(i, 'description_en')} placeholder={t('p.descEn')} aria-label={t('p.descEn')} maxLength={1000} />
              </div>
              <div className="feat-tools">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('qt.up')}>↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === f.features.length - 1} aria-label={t('qt.down')}>↓</button>
                <button type="button" className="danger" onClick={() => setF({ ...f, features: f.features.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>✕</button>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => setF({ ...f, features: [...f.features, { ...FEATURE }] })}>{t('p.addFeature')}</button>
        <label className="check"><input type="checkbox" checked={f.is_active} onChange={set('is_active')} />{t('p.active')}</label>
        {error && <div className="error">{error}</div>}
        <div className="actions">
          <button className="primary">{t('common.save')}</button><button type="button" onClick={onClose}>{t('common.close')}</button>
          {!isNew && <button type="button" onClick={() => onClone(f)} title={t('p.cloneHelp')}>{t('p.clone')}</button>}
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
  const [waiting, setWaiting] = useState(0); // quotes waiting for this person's approval

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (search) p.set('q', search);
    if (view === 'quotes' && status) p.set('status', status);
    try { setRows(await api(view === 'approvals' ? '/approvals' : `/${view}?${p}`)); setError(''); api('/approvals').then((a) => setWaiting(a.length)).catch(() => {}); } catch (err) { setError(err.message); }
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
          {(waiting > 0 || view === 'approvals') && <button className={view === 'approvals' ? 'active' : ''} onClick={() => setView('approvals')}>{t('ap.mine')} {waiting > 0 && <span className="nav-count">{waiting}</span>}</button>}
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
        {view === 'approvals' ? (
          <table className="hover">
            <thead><tr><th>{t('q.number')}</th><th>{t('q.client')}</th><th>{t('ap.by')}</th><th>{t('q.total')}</th><th>{t('q.discount')}</th><th>{t('ap.asked')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setEditing(r)}>
                  <td><strong dir="ltr">{r.ref || `#${r.seq}`}</strong></td><td>{r.contact_name}{r.company_name && <div className="muted">{r.company_name}</div>}</td>
                  <td>{r.created_by_name}</td><td className="num">{money2(r.total)} {r.currency}</td><td className="num">{r.discount_pct ? `${r.discount_pct}%` : ''}</td><td>{r.approval_requested_at ? dateOnly(r.approval_requested_at) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : view === 'quotes' ? (
          <table className="hover">
            <thead><tr><th>{t('q.number')}</th><th>{t('q.client')}</th><th>{t('q.issueDate')}</th><th>{t('q.validUntil')}</th><th>{t('q.total')}</th><th>{t('team.status')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setEditing(r)}>
                  <td><strong dir="ltr">{r.ref || `#${r.seq}`}</strong></td><td>{r.contact_name}{r.company_name && <div className="muted">{r.company_name}</div>}</td>
                  <td dir="ltr" className="num">{r.issue_date}</td><td dir="ltr" className="num">{r.valid_until}</td>
                  <td className="num"><b>{money2(r.total)}</b> {r.currency}</td><td>{r.approval === 'pending' && <span className="badge pending">{t('ap.s.pending')}</span>}{r.approval === 'rejected' && <span className="badge suspended">{t('ap.s.rejected')}</span>} <span className={`badge q-${r.status}`}>{t(`q.status.${r.status}`)}</span></td>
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
        {rows.length === 0 && <p className="muted pad">{view === 'approvals' ? t('ap.none') : view === 'quotes' ? t('q.empty') : t('p.empty')}</p>}
      </div>
      {editing && view !== 'products' && <QuoteModal quote={editing} can={can} onClose={() => setEditing(null)} onSaved={done} />}
      {editing && view === 'products' && (
        <ProductModal key={editing.id || editing.copyOf || 'new'} product={editing} onClose={() => setEditing(null)} onSaved={done}
          // A copy opens as a new product with everything filled in: same price, billing and features, a new name, no code.
          onClone={(f) => setEditing({ ...f, sku: '', copyOf: `copy-${Date.now()}`, name: `${f.name} ${t('p.copyMark')}`, name_en: f.name_en ? `${f.name_en} (copy)` : '', features: f.features.map((x) => ({ ...x })) })} />
      )}
    </>
  );
}
