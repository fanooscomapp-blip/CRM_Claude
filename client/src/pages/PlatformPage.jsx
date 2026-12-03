import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t, dateOnly } from '../lib/i18n.js';

const EMPTY_PLAN = { name: '', max_users: '', max_leads: '', whatsapp: false, meta: false, is_default: false };
const toForm = (p) => ({ id: p.id, name: p.name, max_users: p.max_users ?? '', max_leads: p.max_leads ?? '',
  whatsapp: Boolean(p.features?.whatsapp), meta: Boolean(p.features?.meta), is_default: p.is_default });
const toBody = (f) => ({ name: f.name, max_users: f.max_users === '' ? null : Number(f.max_users),
  max_leads: f.max_leads === '' ? null : Number(f.max_leads), features: { whatsapp: f.whatsapp, meta: f.meta }, is_default: f.is_default });

function PlanRow({ plan, onSave, isNew }) {
  const [f, setF] = useState(plan);
  useEffect(() => setF(plan), [plan]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form className="plan" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <label>{t('plat.planName')}<input value={f.name} onChange={set('name')} required minLength={2} /></label>
      <label>{t('plat.maxUsers')}<input type="number" min="1" dir="ltr" value={f.max_users} onChange={set('max_users')} placeholder={t('plat.emptyUnlimited')} /></label>
      <label>{t('plat.maxLeads')}<input type="number" min="1" dir="ltr" value={f.max_leads} onChange={set('max_leads')} placeholder={t('plat.emptyUnlimited')} /></label>
      <label className="check"><input type="checkbox" checked={f.whatsapp} onChange={set('whatsapp')} />{t('plat.whatsapp')}</label>
      <label className="check"><input type="checkbox" checked={f.meta} onChange={set('meta')} />{t('plat.meta')}</label>
      <label className="check"><input type="checkbox" checked={f.is_default} onChange={set('is_default')} />{t('plat.default')}</label>
      <div className="plan-foot">
        {!isNew && <span className="muted">{plan.tenants} {t('plat.companiesOnPlan')}</span>}
        <button className={isNew ? '' : 'primary'}>{isNew ? t('plat.addPlan') : t('common.save')}</button>
      </div>
    </form>
  );
}

export default function PlatformPage() {
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState('');
  const [newKey, setNewKey] = useState(0);

  const load = async () => {
    try {
      const [tn, pl] = await Promise.all([api('/platform/tenants'), api('/platform/plans')]);
      setTenants(tn); setPlans(pl);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { load(); }, []);
  const run = async (fn) => { try { setError(''); await fn(); await load(); } catch (err) { setError(err.message); } };
  const patchTenant = (id, body) => run(() => api(`/platform/tenants/${id}`, { method: 'PATCH', body }));

  return (
    <div className="page">
      {error && <div className="error">{error}</div>}
      <section className="card">
        <h2>{t('plat.companies')}</h2>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>{t('plat.company')}</th><th>{t('plat.owner')}</th><th>{t('team.status')}</th>
              <th>{t('team.plan')}</th><th>{t('plat.usage')}</th><th>{t('plat.created')}</th><th />
            </tr></thead>
            <tbody>
              {tenants.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.owner_name}<div className="muted" dir="ltr">{c.owner_email}</div></td>
                  <td><span className={`badge ${c.status}`}>{t(`status.${c.status}`)}</span></td>
                  <td>
                    <select value={c.plan_id || ''} onChange={(e) => patchTenant(c.id, { plan_id: e.target.value || null })}>
                      <option value="">{t('plat.noPlan')}</option>
                      {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td dir="ltr">{c.users} / {c.leads}</td>
                  <td>{dateOnly(c.created_at)}</td>
                  <td>
                    {c.status === 'pending' && <button className="primary" onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.approve')}</button>}
                    {c.status === 'active' && <button className="danger" onClick={() => patchTenant(c.id, { status: 'suspended' })}>{t('plat.suspend')}</button>}
                    {c.status === 'suspended' && <button onClick={() => patchTenant(c.id, { status: 'active' })}>{t('plat.reactivate')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>{t('plat.plans')}</h2>
        <div className="plans">
          {plans.map((p) => (
            <PlanRow key={p.id} plan={{ ...toForm(p), tenants: p.tenants }}
              onSave={(f) => run(() => api(`/platform/plans/${p.id}`, { method: 'PATCH', body: toBody(f) }))} />
          ))}
          <PlanRow key={`new-${newKey}`} plan={EMPTY_PLAN} isNew
            onSave={(f) => run(async () => { await api('/platform/plans', { method: 'POST', body: toBody(f) }); setNewKey(newKey + 1); })} />
        </div>
      </section>
    </div>
  );
}
