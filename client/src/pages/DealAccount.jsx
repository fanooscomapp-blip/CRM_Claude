import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.js';
import { Contracts } from './Contracts.jsx';
import { Files } from './CustomersPage.jsx';

// On a deal's card: its documents and its contracts, from the first stage on. Both are kept on the account behind
// the deal (its company, or the person), so once the deal is won they are already on the customer. The account is
// opened the first time something is put on it.
// `onWon` is told when signing a contract also won the deal, so the card's owner can refresh what is behind it.
// `show` picks which of the two is on screen ('contracts' or 'files'); `onCounts` hears how many of each there are.
export default function DealAccount({ lead, can, onWon, show, onCounts }) {
  const [acc, setAcc] = useState(undefined); // undefined: loading · { id: null }: none yet · { id }
  const [startNew, setStartNew] = useState(false);
  const [error, setError] = useState('');
  const editable = can('leads.edit');
  const load = useCallback(() => api(`/leads/${lead.id}/account`).then((a) => { setAcc(a); onCounts?.({ contracts: a.contracts || 0, contracts_pending: a.contracts_pending || 0, files: a.files || 0 }); }).catch((e) => setError(e.message)), [lead.id]); // eslint-disable-line react-hooks/exhaustive-deps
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
        show === 'files'
          ? <div className="deal-files"><Files customerId={acc.id} editable={editable} onCount={(n) => onCounts?.({ files: n })} /></div>
          : <Contracts customerId={acc.id} deals={deals} can={can} leadId={lead.id} startNew={startNew} onChanged={load} onWon={onWon} />
      ) : show === 'files' ? (
        <>
          <div className="side-head"><h3>{t('cust.tab.files')}</h3>{editable && <button type="button" onClick={() => ensure('files')}>{t('da.addFile')}</button>}</div>
          <p className="muted">{t('da.noFiles')}</p>
        </>
      ) : (
        <>
          <div className="side-head"><h3>{t('da.contracts')}</h3>{editable && <button type="button" onClick={() => ensure('contracts')}>{t('ctr.add')}</button>}</div>
          <p className="muted">{t('da.noContracts')}</p>
        </>
      )}
    </div>
  );
}
