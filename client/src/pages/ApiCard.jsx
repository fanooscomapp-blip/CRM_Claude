import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateTime } from '../lib/i18n.js';

// Other systems send leads in: the company makes a key, pastes a small form or calls the address, and sees what arrived.
export default function ApiCard() {
  const [d, setD] = useState(null);
  const [form, setForm] = useState({ name: '', mode: 'review' });
  const [fresh, setFresh] = useState(null); // the key just made, shown once
  const [tab, setTab] = useState('html');
  const [msg, setMsg] = useState(null);
  const [copied, setCopied] = useState('');
  const load = () => api('/api-keys').then(setD).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  if (!d) return <section className="card">{msg ? <p className="error">{msg.text}</p> : <p className="muted">{t('app.loading')}</p>}</section>;

  const create = async (e) => {
    e.preventDefault(); setMsg(null);
    try { setFresh(await api('/api-keys', { method: 'POST', body: form })); setForm({ name: '', mode: 'review' }); await load(); }
    catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const revoke = async (k) => {
    if (!window.confirm(t('apk.revokeConfirm'))) return;
    try { await api(`/api-keys/${k.id}`, { method: 'DELETE' }); if (fresh?.id === k.id) setFresh(null); await load(); } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1500); } catch { /* the text stays selectable */ } };

  const key = fresh?.key || 'YOUR_KEY';
  const snippets = {
    html: `<form action="${d.endpoint}?key=${key}" method="post">
  <input name="name" placeholder="Name" required>
  <input name="phone" placeholder="Phone">
  <input name="email" type="email" placeholder="Email">
  <textarea name="message" placeholder="Message"></textarea>
  <input type="hidden" name="form" value="Contact page">
  <input type="hidden" name="_redirect" value="https://your-site.com/thank-you">
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Send</button>
</form>`,
    curl: `curl -X POST ${d.endpoint} \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Client name","phone":"+201000000000","email":"client@example.com","message":"Interested in the pro plan","form":"Landing page"}'`,
    js: `fetch("${d.endpoint}", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Authorization": "Bearer ${key}" },
  body: JSON.stringify({ name, phone, email, message, form: "Contact page", page_url: location.href })
}).then((r) => r.json());`,
  };

  return (
    <>
      <section className="card">
        <h2>{t('apk.title')}</h2>
        <p className="muted">{t('apk.help')}</p>
        <label>{t('apk.endpoint')}
          <div className="copy-row"><input readOnly dir="ltr" value={d.endpoint} onFocus={(e) => e.target.select()} /><button type="button" onClick={() => copy(d.endpoint, 'url')}>{copied === 'url' ? t('apk.copied') : t('apk.copy')}</button></div>
        </label>

        {fresh && (
          <div className="key-once">
            <strong>{t('apk.once')}</strong>
            <div className="copy-row"><input readOnly dir="ltr" value={fresh.key} onFocus={(e) => e.target.select()} /><button type="button" className="primary" onClick={() => copy(fresh.key, 'key')}>{copied === 'key' ? t('apk.copied') : t('apk.copy')}</button></div>
          </div>
        )}

        <h3>{t('apk.keys')}</h3>
        {d.keys.length === 0 ? <p className="muted">{t('apk.none')}</p> : (
          <table>
            <thead><tr><th>{t('apk.name')}</th><th>{t('apk.key')}</th><th>{t('mp.leadsTo')}</th><th>{t('apk.lastUsed')}</th><th /></tr></thead>
            <tbody>{d.keys.map((k) => (
              <tr key={k.id}>
                <td>{k.name}</td><td dir="ltr"><code>{k.prefix}…</code></td>
                <td>{t(k.mode === 'pipeline' ? 'apk.toPipeline' : 'apk.toReview')}</td>
                <td>{k.last_used_at ? dateTime(k.last_used_at) : t('apk.never')}</td>
                <td><button type="button" className="danger" onClick={() => revoke(k)}>{t('apk.revoke')}</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <form className="row api-new" onSubmit={create}>
          <label>{t('apk.newName')}<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('apk.namePh')} required maxLength={80} /></label>
          <label>{t('mp.leadsTo')}
            <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
              <option value="review">{t('apk.toReview')}</option><option value="pipeline">{t('apk.toPipeline')}</option>
            </select>
          </label>
          <button className="primary">{t('apk.create')}</button>
        </form>
        {msg && <p className={msg.ok ? 'ok-note' : 'error'}>{msg.text}</p>}
      </section>

      <section className="card">
        <h2>{t('apk.howTitle')}</h2>
        <div className="seg" role="tablist">
          {[['html', t('apk.tabForm')], ['js', 'JavaScript'], ['curl', 'cURL']].map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        <p className="muted">{t(`apk.tip.${tab}`)}</p>
        <div className="code-box"><pre dir="ltr"><code>{snippets[tab]}</code></pre><button type="button" onClick={() => copy(snippets[tab], 'code')}>{copied === 'code' ? t('apk.copied') : t('apk.copy')}</button></div>
        <p className="muted">{t('apk.fields')} <code dir="ltr">name, phone, email, company, message, form, page_url, external_id</code></p>
        <p className="muted">{t('apk.safety')}</p>
      </section>

      <section className="card">
        <div className="dash-head"><h2>{t('apk.logTitle')}</h2><button type="button" onClick={load}>{t('apk.refresh')}</button></div>
        {d.requests.length === 0 ? <p className="muted">{t('apk.logNone')}</p> : (
          <table>
            <thead><tr><th>{t('apk.when')}</th><th>{t('apk.name')}</th><th>{t('apk.what')}</th><th>{t('apk.outcome')}</th></tr></thead>
            <tbody>{d.requests.map((r, i) => (
              <tr key={i}>
                <td>{dateTime(r.at)}</td><td>{r.key_name || '—'}</td><td dir="auto">{r.summary || '—'}</td>
                <td><span className={`badge ${r.status < 300 ? 'active' : 'suspended'}`}>{t(`apk.r.${r.result}`)}</span></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
