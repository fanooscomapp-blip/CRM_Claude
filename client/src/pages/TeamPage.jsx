import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { PERMISSION_LABELS, roleLabel } from '../lib/labels.js';

export default function TeamPage({ user, can }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', password: '', role_id: '' });
  const [newRole, setNewRole] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const load = async () => {
    try {
      const [u, r] = await Promise.all([api('/users'), api('/roles')]);
      setUsers(u); setRoles(r.roles); setAllPermissions(r.allPermissions);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); }, []);

  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };

  const addUser = (e) => {
    e.preventDefault();
    run(async () => {
      await api('/users', { method: 'POST', body: { ...form, role_id: form.role_id || roles[roles.length - 1]?.id } });
      setForm({ name: '', email: '', password: '', role_id: '' });
    });
  };

  const togglePermission = (role, perm) => {
    const permissions = role.permissions.includes(perm) ? role.permissions.filter((p) => p !== perm) : [...role.permissions, perm];
    run(() => api(`/roles/${role.id}`, { method: 'PATCH', body: { name: role.name, permissions } }));
  };

  return (
    <div className="page">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <h2>الموظفون</h2>
        <table>
          <thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الحالة</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td dir="ltr">{u.email}</td>
                <td>
                  {can('users.manage') && u.id !== user.id ? (
                    <select value={u.role_id} onChange={(e) => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { role_id: e.target.value } }))}>
                      {roles.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.name)}</option>)}
                    </select>
                  ) : roleLabel(u.role)}
                </td>
                <td>
                  {can('users.manage') && u.id !== user.id ? (
                    <button onClick={() => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } }))}>
                      {u.is_active ? 'إيقاف' : 'تفعيل'}
                    </button>
                  ) : (u.is_active ? 'فعّال' : 'موقوف')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {can('users.manage') && (
          <form className="row add" onSubmit={addUser}>
            <input placeholder="الاسم" value={form.name} onChange={set('name')} required />
            <input placeholder="البريد" type="email" dir="ltr" value={form.email} onChange={set('email')} required />
            <input placeholder="كلمة مرور (8+)" type="password" dir="ltr" value={form.password} onChange={set('password')} required minLength={8} />
            <select value={form.role_id || roles[roles.length - 1]?.id || ''} onChange={set('role_id')}>
              {roles.map((r) => <option key={r.id} value={r.id}>{roleLabel(r.name)}</option>)}
            </select>
            <button className="primary">إضافة موظف</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>الأدوار والصلاحيات</h2>
        <div className="roles">
          {roles.map((role) => (
            <div key={role.id} className="role">
              <h3>{roleLabel(role.name)}</h3>
              {allPermissions.map((perm) => (
                <label key={perm} className="check">
                  <input type="checkbox" checked={role.permissions.includes(perm)}
                    disabled={role.is_system || !can('roles.manage')} onChange={() => togglePermission(role, perm)} />
                  {PERMISSION_LABELS[perm] || perm}
                </label>
              ))}
            </div>
          ))}
        </div>
        {can('roles.manage') && (
          <form className="row add" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('/roles', { method: 'POST', body: { name: newRole, permissions: [] } }); setNewRole(''); }); }}>
            <input placeholder="اسم دور جديد" value={newRole} onChange={(e) => setNewRole(e.target.value)} required minLength={2} />
            <button>إضافة دور</button>
          </form>
        )}
      </section>
    </div>
  );
}
