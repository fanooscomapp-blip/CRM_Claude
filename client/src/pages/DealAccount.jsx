import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';
import { Contracts } from './Contracts.jsx';
import { Files } from './CustomersPage.jsx';

// On a deal's card: its documents and its contracts, from the first stage on. Both are kept on the account behind
// the deal (its company, or the person), so once the deal is won they are already on the customer. The account is
// opened the first time something is put on it.
// `onWon` is told when signing a contract also won the deal, so the card's owner can refresh what is behind it.
export default function DealAccount({ lead, can, onWon }) {
  const [acc, setAcc] = useState(undefined); // undefined: loading · { id: null }: none yet · { id }
  const [startNew, setStartNew] = useState(false);
  const [error, setError] = useState('');
  const editable = can('leads.edit');
  const load = useCallback(() => api(`/leads/${lead.id}/account`).then(setAcc).catch((e) => setError(e.message)), [lead.id]);
  useEffect(() => { load(); }, [load]);
  const ensure = async (what) => {
    try {
      setError('');
      const made = await api(`/leads/${lead.id}/account`, { method: 'POST' });
      setAcc({ id: made.id, is_prospect: true }); if (what === 'contracts') setStartNew(true);
    } catch (err) { setError(err.message); }
  };
  if (acc === undefined) return error ? <p className="error">{error}</p> : null;
  const deals = [{ id: lead.id, title: lead.name, value: lead.value }];
  return (
    <div className="deal-account">
      {error && <p className="error">{error}</p>}
      {acc.id ? (
        <>
          <Contracts customerId={acc.id} deals={deals} can={can} leadId={lead.id} startNew={startNew} onChanged={load} onWon={onWon} />
          <div className="deal-files"><Files customerId={acc.id} editable={editable} /></div>
        </>
      ) : (
        <>
          <div className="side-head spaced-top"><h3>{t('da.contracts')}</h3>{editable && <button type="button" onClick={() => ensure('contracts')}>{t('ctr.add')}</button>}</div>
          <p className="muted">{t('da.noContracts')}</p>
          <div className="side-head spaced-top"><h3>{t('cust.tab.files')}</h3>{editable && <button type="button" onClick={() => ensure('files')}>{t('da.addFile')}</button>}</div>
          <p className="muted">{t('da.noFiles')}</p>
        </>
      )}
    </div>
  );
}
