import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, upload, blobUrl, download } from '../lib/api.js';
import { t, dateOnly, dateTime } from '../lib/i18n.js';

export const KINDS = ['brochure', 'presentation', 'features', 'pricelist', 'other'];
const MB = 1048576;
const fileSize = (n) => (n >= MB * 1024 ? `${(n / MB / 1024).toFixed(1)} GB` : n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const typeTag = (f) => (f.mime === 'application/pdf' ? 'PDF' : f.mime.startsWith('image/') ? 'IMG' : (f.name.split('.').pop() || '').slice(0, 4).toUpperCase() || 'FILE');
const openFile = (f) => (/^(application\/pdf|image\/)/.test(f.mime) ? blobUrl(`/library/${f.id}/file`).then((u) => window.open(u, '_blank', 'noopener')) : download(`/library/${f.id}/file`, f.name));

function FileModal({ file, products, fileMax, onClose, onSaved }) {
  const isNew = !file.id;
  const [f, setF] = useState({ title: file.title || '', description: file.description || '', kind: file.kind || 'brochure', product_id: file.product_id || '' });
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = (e) => {
    const x = e.target.files[0]; setPicked(x || null); setError('');
    if (x && !f.title.trim()) setF({ ...f, title: x.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') });
  };
  const save = async (e) => {
    e.preventDefault(); setError('');
    if (isNew && !picked) return setError(t('lib.pickFile'));
    if (isNew && picked.size > fileMax) return setError(`${t('lib.tooBig')} ${fileSize(fileMax)}`);
    setBusy(true);
    try {
      if (isNew) await upload(`/library?${new URLSearchParams({ name: picked.name, ...f })}`, picked);
      else await api(`/library/${file.id}`, { method: 'PATCH', body: f });
      onSaved();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="overlay">
      <form className="card modal" onSubmit={save}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{isNew ? t('lib.add') : t('lib.edit')}</h2>
        {isNew && <label>{t('lib.file')}<input type="file" onChange={pick} accept=".pdf,.png,.jpg,.jpeg,.webp,.pptx,.docx,.xlsx" /><small className="muted">{t('lib.fileHelp')} {fileSize(fileMax)}</small></label>}
        <label>{t('lib.name')}<input value={f.title} onChange={set('title')} maxLength={160} required /></label>
        <div className="row">
          <label>{t('lib.kind')}<select value={f.kind} onChange={set('kind')}>{KINDS.map((k) => <option key={k} value={k}>{t(`lib.kind.${k}`)}</option>)}</select></label>
          <label>{t('lib.product')}<select value={f.product_id} onChange={set('product_id')}><option value="">{t('lib.general')}</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        </div>
        <label>{t('lib.desc')}<textarea rows="2" value={f.description} onChange={set('description')} maxLength={500} placeholder={t('lib.descHelp')} /></label>
        {error && <div className="error">{error}</div>}
        <div className="actions"><button className="primary" disabled={busy}>{busy ? t('lib.uploading') : t('common.save')}</button><button type="button" onClick={onClose}>{t('common.close')}</button></div>
      </form>
    </div>
  );
}

const waNumber = (phone) => String(phone || '').replace(/\D/g, '');
const copyText = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };

// Pick files and hand them to a client: by WhatsApp or email, or as links to paste anywhere.
// With a lead, each link is that client's own, so the card shows whether they opened it.
export function SendMaterials({ leadId: givenLead, productIds = [], preselect = [], top = false, onClose }) {
  const [leadId, setLeadId] = useState(givenLead || null);
  const [who, setWho] = useState('');           // looking for a client, when opened from the library
  const [found, setFound] = useState([]);
  const [lib, setLib] = useState(null);
  const [info, setInfo] = useState(null);       // { lead, sent } when there is a client
  const [picked, setPicked] = useState(new Set(preselect));
  const [channel, setChannel] = useState('whatsapp');
  const [message, setMessage] = useState('');
  const [subject, setSubject] = useState('');
  const [attach, setAttach] = useState(true);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);   // { channel, links, text, attached }
  const [copied, setCopied] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    api('/library').then((l) => {
      setLib(l);
      if (!preselect.length && productIds.length) setPicked(new Set(l.files.filter((f) => productIds.includes(f.product_id)).map((f) => f.id)));
    }).catch((e) => setError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setInfo(null); if (leadId) api(`/leads/${leadId}/materials`).then(setInfo).catch((e) => setError(e.message)); }, [leadId]);
  useEffect(() => {
    if (leadId || who.trim().length < 2) { setFound([]); return undefined; }
    const timer = setTimeout(() => api(`/leads?q=${encodeURIComponent(who.trim())}`).then((r) => setFound((r.leads || r).slice(0, 6))).catch(() => {}), 250);
    return () => clearTimeout(timer);
  }, [who, leadId]);
  const lead = info?.lead;
  useEffect(() => { if (lead && !touched.current) setMessage(`${t('lib.hello')} ${lead.name}،\n${t('lib.helloBody')}`); }, [lead]);
  useEffect(() => { setChannel(leadId ? 'whatsapp' : 'link'); }, [leadId]);

  const files = useMemo(() => {
    const all = lib?.files || []; const s = find.trim().toLowerCase();
    return all.filter((f) => !s || `${f.title} ${f.product_name || ''}`.toLowerCase().includes(s))
      .sort((a, b) => Number(productIds.includes(b.product_id)) - Number(productIds.includes(a.product_id)));
  }, [lib, find, productIds]);
  const toggle = (id) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const chosen = (lib?.files || []).filter((f) => picked.has(f.id));
  const total = chosen.reduce((n, f) => n + f.size, 0);
  const emailBlock = channel !== 'email' ? '' : !lib?.can_email ? t('lib.noSmtp') : lead && !lead.email ? t('lib.noEmail') : '';
  const tooBigToAttach = total > 15 * MB;

  const send = async () => {
    setBusy(true); setError('');
    try {
      const r = await api('/library/share', { method: 'POST', body: { file_ids: chosen.map((f) => f.id), lead_id: leadId || undefined, channel, message: message.trim() || undefined, subject: subject.trim() || undefined, attach: attach && !tooBigToAttach } });
      const text = [channel === 'link' ? null : message.trim(), r.links.map((l) => `${l.title}\n${l.url}`).join('\n\n')].filter(Boolean).join('\n\n');
      setResult({ channel, links: r.links, text, attached: r.attached });
      if (channel === 'link') setCopied(await copyText(r.links.map((l) => l.url).join('\n')));
      if (leadId) api(`/leads/${leadId}/materials`).then(setInfo).catch(() => {});
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className={top ? 'overlay top' : 'overlay'} onClick={(e) => e.stopPropagation()}>
      <div className="card modal wide send-mat">
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('lib.send')}{lead && <span className="muted"> · {lead.name}</span>}</h2>
        {result ? (
          <div className="send-done">
            <p className="send-ok">{result.channel === 'email' ? `${t('lib.emailed')} ${lead?.email || ''}` : result.channel === 'whatsapp' ? t('lib.linksReady') : copied ? t('lib.copied') : t('lib.linksReady')}</p>
            {result.channel === 'email' && result.attached && <p className="muted">{t('lib.attachedNote')}</p>}
            {!(result.channel === 'email' && result.attached) && (
              <ul className="send-links">{result.links.map((l) => <li key={l.url}><strong>{l.title}</strong><a href={l.url} target="_blank" rel="noreferrer" dir="ltr">{l.url}</a></li>)}</ul>
            )}
            <div className="actions">
              {result.channel === 'whatsapp' && <a className="button wa-button" href={`https://wa.me/${waNumber(lead?.phone)}?text=${encodeURIComponent(result.text)}`} target="_blank" rel="noreferrer">{t('lib.openWa')}</a>}
              {result.channel !== 'email' && <button type="button" onClick={async () => setCopied(await copyText(result.channel === 'link' ? result.links.map((l) => l.url).join('\n') : result.text))}>{copied ? t('lib.copied') : t('lib.copy')}</button>}
              <button type="button" onClick={onClose}>{t('common.close')}</button>
            </div>
            {leadId && result.channel !== 'email' && <p className="muted">{t('lib.trackNote')}</p>}
          </div>
        ) : (
          <>
            <div className="send-cols">
              <div>
                <input className="search" placeholder={t('lib.search')} value={find} onChange={(e) => setFind(e.target.value)} aria-label={t('lib.search')} />
                <div className="send-list">
                  {lib && lib.files.length === 0 && <p className="muted">{t('lib.empty')}</p>}
                  {files.map((f) => (
                    <label key={f.id} className={picked.has(f.id) ? 'send-file on' : 'send-file'}>
                      <input type="checkbox" checked={picked.has(f.id)} onChange={() => toggle(f.id)} />
                      <span className="file-kind">{typeTag(f)}</span>
                      <span className="send-file-text"><strong>{f.title}</strong><small className="muted">{[f.product_name || t('lib.general'), t(`lib.kind.${f.kind}`), fileSize(f.size)].join(' · ')}</small></span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                {!givenLead && (leadId
                  ? <p className="send-who"><span>{t('lib.to')} <strong>{lead?.name || '…'}</strong></span><button type="button" className="link" onClick={() => { setLeadId(null); setWho(''); }}>{t('lib.change')}</button></p>
                  : (
                    <div className="send-pick">
                      <input className="search" value={who} onChange={(e) => setWho(e.target.value)} placeholder={t('lib.findClient')} aria-label={t('lib.findClient')} />
                      {found.map((l) => <button key={l.id} type="button" className="send-found" onClick={() => setLeadId(l.id)}><strong>{l.name}</strong><small className="muted">{[l.company, l.title].filter(Boolean).join(' · ')}</small></button>)}
                    </div>
                  ))}
                <div className="seg" role="tablist">
                  {(leadId ? ['whatsapp', 'email', 'link'] : ['link']).map((c) => <button key={c} type="button" role="tab" aria-selected={channel === c} className={channel === c ? 'active' : ''} onClick={() => setChannel(c)}>{t(`lib.ch.${c}`)}</button>)}
                </div>
                {channel === 'email' && <label>{t('lib.subject')}<input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder={chosen.map((f) => f.title).join(' · ')} /></label>}
                {channel !== 'link' && <label>{t('lib.message')}<textarea rows="4" value={message} onChange={(e) => { touched.current = true; setMessage(e.target.value); }} maxLength={3000} /></label>}
                {channel === 'email' && (
                  <label className="check"><input type="checkbox" checked={attach && !tooBigToAttach} disabled={tooBigToAttach} onChange={(e) => setAttach(e.target.checked)} />
                    <span>{t('lib.attach')}<small className="muted">{tooBigToAttach ? t('lib.attachTooBig') : t('lib.attachHelp')}</small></span></label>
                )}
                {channel === 'whatsapp' && <p className="muted">{t('lib.waHelp')}</p>}
                {channel === 'link' && <p className="muted">{leadId ? t('lib.linkHelpLead') : t('lib.linkHelp')}</p>}
                {emailBlock && <p className="error">{emailBlock}</p>}
              </div>
            </div>
            {error && <div className="error">{error}</div>}
            <div className="actions">
              <button type="button" className="primary" disabled={busy || !chosen.length || Boolean(emailBlock)} onClick={send}>
                {channel === 'email' ? t('lib.sendEmail') : channel === 'whatsapp' ? t('lib.makeWa') : t('lib.makeLink')}{chosen.length > 0 && ` (${chosen.length})`}
              </button>
              <button type="button" onClick={onClose}>{t('common.close')}</button>
            </div>
            {info?.sent?.length > 0 && <SentList sent={info.sent} />}
          </>
        )}
      </div>
    </div>
  );
}

// What a client was sent before, newest first, with whether they opened it.
export function SentList({ sent, compact = false }) {
  return (
    <div className={compact ? 'sent-list compact' : 'sent-list'}>
      {!compact && <h3>{t('lib.sentBefore')}</h3>}
      {sent.slice(0, compact ? 6 : 30).map((s) => (
        <div key={s.id} className="sent-line">
          <span><strong>{s.title}</strong><small className="muted">{[t(`lib.ch.${s.channel}`), s.by_name, dateOnly(s.created_at)].filter(Boolean).join(' · ')}</small></span>
          {s.opens > 0 ? <span className="badge mat-opened" title={dateTime(s.last_opened_at)}>{t('lib.opened')}{s.opens > 1 ? ` ×${s.opens}` : ''}</span> : <span className="badge mat-waiting">{t('lib.notOpened')}</span>}
        </div>
      ))}
    </div>
  );
}

export default function LibraryPage({ can }) {
  const [lib, setLib] = useState(null);
  const [products, setProducts] = useState([]);
  const [kind, setKind] = useState('');
  const [product, setProduct] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [sending, setSending] = useState(null);
  const [error, setError] = useState('');
  const manage = can('products.manage');
  const load = useCallback(() => api('/library').then(setLib).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); api('/products').then((r) => setProducts(r.products || r)).catch(() => {}); }, [load]);
  const remove = async (f) => {
    if (!window.confirm(`${t('common.delete')}: ${f.title}?\n${t('lib.deleteWarn')}`)) return;
    try { await api(`/library/${f.id}`, { method: 'DELETE' }); load(); } catch (err) { setError(err.message); }
  };
  const all = lib?.files || [];
  const s = search.trim().toLowerCase();
  const rows = all.filter((f) => (!kind || f.kind === kind) && (!product || (product === 'none' ? !f.product_id : f.product_id === product)) && (!s || `${f.title} ${f.description || ''} ${f.product_name || ''}`.toLowerCase().includes(s)));
  const pct = lib ? Math.min(100, Math.round((lib.usage.used / Math.max(1, lib.usage.max)) * 100)) : 0;
  return (
    <>
      <div className="toolbar">
        <input className="search" placeholder={t('lib.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="filter" value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('lib.kind')}>
          <option value="">{t('lib.allKinds')}</option>{KINDS.map((k) => <option key={k} value={k}>{t(`lib.kind.${k}`)}</option>)}
        </select>
        <select className="filter" value={product} onChange={(e) => setProduct(e.target.value)} aria-label={t('lib.product')}>
          <option value="">{t('lib.allProducts')}</option><option value="none">{t('lib.general')}</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="spacer" />
        {lib && (
          <div className={pct >= 90 ? 'lib-usage full' : 'lib-usage'} title={t('lib.space')}>
            <span dir="ltr">{fileSize(lib.usage.used)} / {fileSize(lib.usage.max)}</span><i><b style={{ width: `${pct}%` }} /></i>
          </div>
        )}
        {manage && <button className="primary" onClick={() => setEditing({})}>{t('lib.addBtn')}</button>}
      </div>
      {error && <div className="error">{error}</div>}
      {lib && all.length === 0 && (
        <div className="card lib-empty"><h3>{t('lib.emptyTitle')}</h3><p className="muted">{manage ? t('lib.emptyManage') : t('lib.emptyRep')}</p>
          {manage && <button className="primary" onClick={() => setEditing({})}>{t('lib.addBtn')}</button>}</div>
      )}
      {all.length > 0 && rows.length === 0 && <p className="muted">{t('lib.noMatch')}</p>}
      <div className="lib-grid">
        {rows.map((f) => (
          <article key={f.id} className="card lib-card">
            <button type="button" className="lib-open" onClick={() => openFile(f).catch((e) => setError(e.message))} title={t('lib.view')}>
              <span className="file-kind">{typeTag(f)}</span>
              <span className="lib-title"><strong>{f.title}</strong><small className="muted">{[f.product_name || t('lib.general'), t(`lib.kind.${f.kind}`)].join(' · ')}</small></span>
            </button>
            {f.description && <p className="lib-desc">{f.description}</p>}
            <p className="lib-meta muted"><span dir="ltr">{fileSize(f.size)}</span> · {dateOnly(f.created_at)}{f.sent > 0 && <> · {t('lib.sentN')} {f.sent} · {t('lib.openedN')} {f.opened}</>}</p>
            <div className="lib-acts">
              {can('leads.edit') && <button type="button" className="primary" onClick={() => setSending(f)}>{t('lib.share')}</button>}
              <button type="button" onClick={() => openFile(f).catch((e) => setError(e.message))}>{t('lib.view')}</button>
              {manage && <><button type="button" onClick={() => setEditing(f)}>{t('lib.editBtn')}</button><button type="button" className="link danger-text" onClick={() => remove(f)} aria-label={t('common.delete')}>✕</button></>}
            </div>
          </article>
        ))}
      </div>
      {editing && <FileModal file={editing} products={products} fileMax={lib?.file_max || 25 * MB} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {sending && <SendMaterials preselect={[sending.id]} onClose={() => { setSending(null); load(); }} />}
    </>
  );
}
