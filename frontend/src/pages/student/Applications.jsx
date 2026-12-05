import { ClipboardCheck } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { fmtDate, fmtDateTime, lpa, title } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, useToast } from '../../components/ui';

function Timeline({ app }) {
  const rounds = app.rounds || [];
  return (
    <div className="timeline">
      <div className="tl-step done"><div className="tl-dot">✓</div><b>Applied</b><span>{fmtDate(app.applied_at)}</span></div>
      {rounds.map((r) => {
        const cls = r.result === 'PASSED' ? 'done' : ['FAILED', 'ABSENT'].includes(r.result) ? 'fail'
          : ['SHORTLISTED', 'IN_PROCESS', 'APPLIED'].includes(app.status) && r.round_no === app.current_round + 1 ? 'now' : '';
        return (
          <div key={r.round_no} className={`tl-step ${cls}`}>
            <div className="tl-dot">{r.result === 'PASSED' ? '✓' : cls === 'fail' ? '✕' : r.round_no}</div>
            <b>{r.round_name}</b>
            <span>{r.result ? `${title(r.result)}${r.score != null ? ` · ${r.score}` : ''}` : r.scheduled_at ? fmtDateTime(r.scheduled_at) : title(r.round_type)}</span>
          </div>
        );
      })}
      <div className={`tl-step ${app.status === 'SELECTED' ? 'done' : app.status === 'REJECTED' ? 'fail' : ''}`}>
        <div className="tl-dot">{app.status === 'SELECTED' ? '★' : '•'}</div><b>Result</b><span>{title(app.status)}</span>
      </div>
    </div>
  );
}

export default function Applications() {
  const { data, loading, error, reload } = useFetch('/applications/me');
  const toast = useToast();
  const withdraw = async (a) => {
    if (!confirm(`Withdraw your application to ${a.company_name}?`)) return;
    try { await api.post(`/applications/${a.application_id}/withdraw`); toast.success('Application withdrawn'); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="My applications" subtitle="Track every application round by round." />
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={ClipboardCheck} title="No applications yet">Head to Drives to apply.</Empty> : (
        <div className="stack">
          {data.map((a) => (
            <Card key={a.application_id}>
              <div className="row between wrap mb">
                <div><h3>{a.company_name} <span className="muted" style={{ fontWeight: 500 }}>· {a.job_title}</span></h3>
                  <div className="small muted">{lpa(a.ctc_lpa)} · {a.location} · applied {fmtDate(a.applied_at)}</div></div>
                <div className="row">
                  <Badge value={a.status} />
                  {a.offer_status && <Badge value={a.offer_status}>Offer {title(a.offer_status)}</Badge>}
                  {['APPLIED', 'SHORTLISTED'].includes(a.status) && <button className="btn sm danger" onClick={() => withdraw(a)}>Withdraw</button>}
                </div>
              </div>
              <Timeline app={a} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
