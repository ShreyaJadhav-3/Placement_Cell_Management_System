import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { fmtDate, lpa, title } from '../../lib/format';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader, useToast } from '../../components/ui';

export default function StudentOffers() {
  const { data, loading, error, reload } = useFetch('/applications/offers/me');
  const { refresh } = useAuth();
  const [confirmFor, setConfirmFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const accepted = data?.find((o) => o.status === 'ACCEPTED');

  const respond = async (o, action) => {
    setBusy(true);
    try {
      const r = await api.post(`/applications/offers/${o.offer_id}/${action}`);
      toast.success(action === 'accept'
        ? `Accepted ${o.company_name}${r.data.released?.length ? ' — your earlier offer was released' : ''}. Congratulations!`
        : `Declined ${o.company_name}`);
      setConfirmFor(null); reload(); refresh();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <PageHeader title="Offers" subtitle="Offers you have received from recruiters." />
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={Trophy} title="No offers yet">Offers appear here automatically when you clear the final round of a drive.</Empty> : (
        <div className="grid g2">
          {data.map((o) => (
            <div key={o.offer_id} className="card card-pad stack" style={{ gap: 12, borderColor: o.status === 'ACCEPTED' ? 'var(--success)' : undefined }}>
              <div className="row between"><div><h2>{o.company_name}</h2><div className="small muted">{o.job_title} · {o.location} · {title(o.job_type)}</div></div><Badge value={o.status} /></div>
              <div style={{ fontFamily: 'var(--display)', fontSize: 34, fontWeight: 600, color: 'var(--ink)' }}>{lpa(o.ctc_lpa)}</div>
              <dl className="kv"><dt>Offered on</dt><dd>{fmtDate(o.offer_date)}</dd><dt>Reply by</dt><dd>{fmtDate(o.respond_by)}</dd><dt>Joining</dt><dd>{fmtDate(o.joining_date)}</dd></dl>
              {o.status === 'PENDING' && (
                <div className="row">
                  <button className="btn success" onClick={() => setConfirmFor(o)}>Accept offer</button>
                  <button className="btn danger" disabled={busy} onClick={() => confirm(`Decline the ${o.company_name} offer? This cannot be undone.`) && respond(o, 'decline')}>Decline</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <Modal open={!!confirmFor} onClose={() => setConfirmFor(null)} title="Accept this offer?"
        footer={<><button className="btn" onClick={() => setConfirmFor(null)}>Cancel</button><button className="btn success" disabled={busy} onClick={() => respond(confirmFor, 'accept')}>{busy ? 'Accepting…' : 'Yes, accept'}</button></>}>
        {confirmFor && <>
          <p>You are accepting <b>{confirmFor.company_name}</b> at <b>{lpa(confirmFor.ctc_lpa)}</b>.</p>
          {accepted && <div className="alert warn mt small">You already accepted {accepted.company_name} ({lpa(accepted.ctc_lpa)}). That offer will be released.</div>}
          <div className="alert info mt small">After accepting, the placement policy lets you apply only to dream drives with a much higher CTC.</div>
        </>}
      </Modal>
    </>
  );
}
