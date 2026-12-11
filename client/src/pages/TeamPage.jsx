import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, roleLabel, getLang, initials } from '../lib/i18n.js';

function LeavesModal({ person, onClose }) {
  const today = new Date().toISOString().slice(0, 10);
  const [leaves, setLeaves] = useState([]);
  const [f, setF] = useState({ starts_on: today, ends_on: today, note: '' });
  const [error, setError] = useState('');
  const load = () => api(`/users/${person.id}/leaves`).then(setLeaves).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };
  return (
    <div className="overlay">
      <div className="card modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-x" onClick={onClose} aria-label={t('common.close')}>✕</button>
        <h2>{t('avail.leaves')} · {person.name}</h2>
        {error && <div className="error">{error}</div>}
        {leaves.length === 0 && <p className="muted">{t('avail.noLeaves')}</p>}
        {leaves.map((lv) => (
          <div key={lv.id} className="task-line">
            <span className="task-main"><span dir="ltr">{lv.starts_on} → {lv.ends_on}</span>{lv.note && <span className="muted">{lv.note}</span>}</span>
            <button className="danger" onClick={() => run(() => api(`/leaves/${lv.id}`, { method: 'DELETE' }))}>{t('common.delete')}</button>
          </div>
        ))}
        <form className="spaced-top" onSubmit={(e) => { e.preventDefault(); run(() => api(`/users/${person.id}/leaves`, { method: 'POST', body: f })); }}>
          <div className="row">
            <label>{t('avail.from')}<input type="date" dir="ltr" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value, ends_on: e.target.value > f.ends_on ? e.target.value : f.ends_on })} required /></label>
            <label>{t('avail.to')}<input type="date" dir="ltr" value={f.ends_on} min={f.starts_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} required /></label>
          </div>
          <label>{t('avail.note')}<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <div className="actions"><button className="primary">{t('avail.addLeave')}</button><button type="button" onClick={onClose}>{t('common.close')}</button></div>
        </form>
      </div>
    </div>
  );
}

// Indented view of who reports to whom (roots are people without a manager).
function TeamTree({ users }) {
  const active = users.filter((u) => u.is_active);
  const ids = new Set(active.map((u) => u.id));
  const childrenOf = (id) => active.filter((u) => (u.manager_id && ids.has(u.manager_id) ? u.manager_id : null) === id);
  const render = (parent, depth, seen) => childrenOf(parent).filter((u) => !seen.has(u.id)).map((u) => (
    <div key={u.id}>
      <div className="tree-row" style={{ paddingInlineStart: depth * 26 }}>
        <span className="avatar small">{initials(u.name)}</span><strong>{u.name}</strong><span className="muted">{roleLabel(u.role)}</span>
      </div>
      {render(u.id, depth + 1, new Set([...seen, u.id]))}
    </div>
  ));
  return <div className="tree">{render(null, 0, new Set())}</div>;
}

export default function TeamPage({ user, can }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', role_id: '', manager_id: '' });
  const [inviteLink, setInviteLink] = useState(null);
  const [notice, setNotice] = useState('');
  const defaultRole = () => (roles.find((r) => r.name === 'Sales Agent') || roles[roles.length - 1])?.id || '';
  const [newRole, setNewRole] = useState('');
  const [error, setError] = useState('');
  const [resetting, setResetting] = useState(null);
  const [leavesFor, setLeavesFor] = useState(null);
  // Same rule as the server: yourself, whoever manages users, or a manager for their own team.
  const canAvail = (u) => u.id === user.id || can('users.manage') || (can('leads.assign') && u.assignable);
  const [newPassword, setNewPassword] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const load = async () => {
    try {
      const [u, r] = await Promise.all([api('/users'), api('/roles')]);
      setUsers(u); setRoles(r.roles); setAllPermissions(r.allPermissions);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); }, []);

  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };

  const afterInvite = (res) => { if (res.invite_sent) { setNotice(t('team.inviteSent')); } else if (res.invite_link) { setInviteLink(res.invite_link); } };
  const addUser = (e) => {
    e.preventDefault();
    setNotice('');
    run(async () => {
      afterInvite(await api('/users', { method: 'POST', body: { ...form, role_id: form.role_id || defaultRole(), manager_id: form.manager_id || null, lang: getLang() } }));
      setForm({ name: '', email: '', role_id: '', manager_id: '' });
    });
  };
  const resend = (u) => { setNotice(''); run(async () => afterInvite(await api(`/users/${u.id}/invite`, { method: 'POST', body: { lang: getLang() } }))); };

  const togglePermission = (role, perm) => {
    const permissions = role.permissions.includes(perm) ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm];
    run(() => api(`/roles/${role.id}`, { method: 'PATCH', body: { name: role.name, permissions, scope: role.scope } }));
  };

  return (
    <div className="page">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <h2>{t('team.users')}</h2>
        {user.plan && (
          <p className="muted">
            {t('team.plan')}: {user.plan.name} · {t('team.usersUsed')}: {users.filter((u) => u.is_active).length} / {user.plan.max_users ?? t('common.unlimited')}
          </p>
        )}
        <div className="table-wrap">
        <table>
          <thead><tr><th>{t('team.name')}</th><th>{t('team.code')}</th><th>{t('team.email')}</th><th>{t('team.role')}</th><th>{t('team.manager')}</th><th>{t('avail.col')}</th><th>{t('team.status')}</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name} {u.invite_pending && <span className="badge pending">{t('team.invited')}</span>}</td>
                <td>{can('users.manage')
                  ? <input className="code-in" dir="ltr" defaultValue={u.code || ''} key={u.code || ''} maxLength={6} placeholder="—" aria-label={t('team.code')} title={t('team.codeHelp')}
                      onBlur={(e) => { const v = e.target.value.trim().toUpperCase(); if (v !== (u.code || '')) run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { code: v || null } })).then(() => { e.target.value = v; }); }} />
                  : <span dir="ltr">{u.code}</span>}</td>
                <td dir="ltr">{u.email}</td>
                <td>
                  {can('users.manage') && u.id !== user.id ? (
                    <select value={u.role_id} onChange={(e) => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { role_id: e.target.value } }))}>
                      {roles.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.name)}</option>)}
                    </select>
                  ) : roleLabel(u.role)}
                </td>
                <td>
                  {can('users.manage') ? (
                    <select value={u.manager_id || ''} aria-label={t('team.manager')}
                      onChange={(e) => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { manager_id: e.target.value || null } }))}>
                      <option value="">{t('team.noManager')}</option>
                      {users.filter((m) => m.id !== u.id && m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  ) : (u.manager_name || t('team.noManager'))}
                </td>
                <td>
                  <div className="cell-actions">
                    <span className={`badge ${u.on_leave ? 'pending' : u.is_available ? 'active' : 'suspended'}`}>
                      {u.on_leave ? t('avail.onLeave') : u.is_available ? t('avail.available') : t('avail.unavailable')}
                    </span>
                    {canAvail(u) && (
                      <>
                        <button onClick={() => run(() => api(`/users/${u.id}/availability`, { method: 'PATCH', body: { is_available: !u.is_available } }))}>
                          {u.is_available ? t('avail.setOff') : t('avail.setOn')}
                        </button>
                        <button onClick={() => setLeavesFor(u)}>{t('avail.leaves')}</button>
                      </>
                    )}
                  </div>
                </td>
                <td>
                  {can('users.manage') && u.id !== user.id ? (
                    <div className="cell-actions">
                      <button onClick={() => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } }))}>
                        {u.is_active ? t('team.deactivate') : t('team.activate')}
                      </button>
                      {u.invite_pending
                        ? <button onClick={() => resend(u)}>{t('team.resend')}</button>
                        : <button onClick={() => setResetting(u)}>{t('team.resetPassword')}</button>}
                    </div>
                  ) : (u.is_active ? t('team.active') : t('team.inactive'))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {can('users.manage') && (
          <>
            <form className="row add" onSubmit={addUser}>
              <input placeholder={t('team.name')} value={form.name} onChange={set('name')} required />
              <input placeholder={t('team.email')} type="email" dir="ltr" value={form.email} onChange={set('email')} required />
              <select value={form.role_id || defaultRole()} onChange={set('role_id')} aria-label={t('team.role')}>
                {roles.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.name)}</option>)}
              </select>
              <select value={form.manager_id} onChange={set('manager_id')} aria-label={t('team.manager')}>
                <option value="">{t('team.manager')}: {t('team.noManager')}</option>
                {users.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{t('team.manager')}: {m.name}</option>)}
              </select>
              <button className="primary">{t('team.invite')}</button>
            </form>
            <p className="muted spaced-top">{t('team.inviteHelp')}</p>
            {notice && <p className="ok-note">{notice}</p>}
          </>
        )}
      </section>

      <section className="card">
        <h2>{t('team.tree')}</h2>
        <p className="muted">{t('team.treeHelp')}</p>
        <TeamTree users={users} />
      </section>

      <section className="card">
        <h2>{t('team.roles')}</h2>
        <div className="roles">
          {roles.map((role) => (
            <div key={role.id} className="role">
              <h3>{roleLabel(role.name)}</h3>
              <label>{t('team.scope')}
                <select value={role.scope} disabled={role.is_system || !can('roles.manage')}
                  onChange={(e) => run(() => api(`/roles/${role.id}`, { method: 'PATCH', body: { name: role.name, permissions: role.permissions, scope: e.target.value } }))}>
                  {['own', 'team', 'all'].map((k) => <option key={k} value={k}>{t(`scope.${k}`)}</option>)}
                </select>
              </label>
              {allPermissions.map((perm) => (
                <label key={perm} className="check">
                  <input type="checkbox" checked={role.permissions.includes(perm)}
                    disabled={role.is_system || !can('roles.manage')} onChange={() => togglePermission(role, perm)} />
                  {t(`perm.${perm}`)}
                </label>
              ))}
            </div>
          ))}
        </div>
        {can('roles.manage') && (
          <form className="row add" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/roles', { method: 'POST', body: { name: newRole, permissions: [], scope: 'own' } }); setNewRole(''); }); }}>
            <input placeholder={t('team.newRole')} value={newRole} onChange={(e) => setNewRole(e.target.value)} required minLength={2} />
            <button>{t('team.addRole')}</button>
          </form>
        )}
      </section>
      {leavesFor && <LeavesModal person={leavesFor} onClose={() => { setLeavesFor(null); load(); }} />}
      {inviteLink && (
        <div className="overlay">
          <div className="card modal" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="modal-x" onClick={() => setInviteLink(null)} aria-label={t('common.close')}>✕</button>
            <h2>{t('team.inviteLinkTitle')}</h2>
            <p>{t('team.inviteLinkBody')}</p>
            <input readOnly dir="ltr" value={inviteLink} onFocus={(e) => e.target.select()} />
            <div className="actions">
              <button className="primary" onClick={() => navigator.clipboard?.writeText(inviteLink).then(() => setNotice(t('team.copied')))}>{t('team.copy')}</button>
              <button onClick={() => setInviteLink(null)}>{t('common.close')}</button>
            </div>
          </div>
        </div>
      )}
      {resetting && (
        <div className="overlay">
          <form className="card modal small" onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => { await api(`/users/${resetting.id}`, { method: 'PATCH', body: { password: newPassword } }); setResetting(null); setNewPassword(''); });
            }}>
            <button type="button" className="modal-x" onClick={() => setResetting(null)} aria-label={t('common.close')}>✕</button>
            <h2>{t('team.resetPassword')} · {resetting.name}</h2>
            <label>{t('team.resetPrompt')}<input type="password" dir="ltr" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} autoFocus /></label>
            <div className="actions">
              <button className="primary">{t('common.save')}</button>
              <button type="button" onClick={() => setResetting(null)}>{t('common.close')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
