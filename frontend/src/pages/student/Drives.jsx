import { useState } from 'react';
import { Briefcase, CheckCircle2, Lock, MapPin } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { daysLeft, fmtDate, fmtDateTime, lpa, title } from '../../lib/format';
import CompanyLogo from '../../components/CompanyLogo';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHeader, Seg, useToast } from '../../components/ui';

function DriveModal({ id, onClose, onApplied }) {
  const { data: d, loading } = useFetch(`/drives/${id}`);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const apply = async () => {
    setBusy(true);
    try { await api.post(`/drives/${id}/apply`); toast.success(`Applied to ${d.company_name}`); onApplied(); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open wide onClose={onClose} title={d ? `${d.company_name} · ${d.job_title}` : 'Drive'}
      footer={d && (d.my_application ? <Badge value={d.my_application.status}>Applied · {title(d.my_application.status)}</Badge>
        : d.eligibility_reason ? <span className="small muted row"><Lock size={14} /> {d.eligibility_reason}</span>
          : <button className="btn accent" disabled={busy} onClick={apply}>{busy ? 'Applying…' : 'Apply now'}</button>)}>
      {loading || !d ? <Loading /> : (
        <div className="grid g2">
          <div>
            <dl className="kv">
              <dt>CTC</dt><dd>{lpa(d.ctc_lpa)}{d.stipend_monthly ? ` · stipend ₹${d.stipend_monthly.toLocaleString('en-IN')}/mo` : ''}</dd>
              <dt>Type</dt><dd>{title(d.job_type)}</dd><dt>Location</dt><dd>{d.location}</dd>
              <dt>Apply by</dt><dd>{fmtDateTime(d.apply_deadline)}</dd><dt>Drive date</dt><dd>{fmtDate(d.drive_date)}</dd>
              <dt>Eligibility</dt><dd>CGPA ≥ {d.min_cgpa}, backlogs ≤ {d.max_backlogs}, 10th/12th ≥ {d.min_tenth}/{d.min_twelfth}%</dd>
              <dt>Branches</dt><dd>{d.departments.length ? d.departments.map((x) => x.dept_code).join(', ') : 'All'}</dd>
            </dl>
            <h3 className="mt mb">Selection process</h3>
            <div className="timeline">{d.rounds.map((r) => (
              <div key={r.round_no} className="tl-step"><div className="tl-dot">{r.round_no}</div><b>{r.round_name}</b><span>{title(r.round_type)}</span></div>
            ))}</div>
          </div>
          <div>
            <h3 className="mb">About the role</h3>
            <p className="small" style={{ whiteSpace: 'pre-wrap', color: 'var(--ink-2)' }}>{d.job_description || '—'}</p>
            <h3 className="mt mb">About {d.company_name}</h3>
            <p className="small muted">{d.company_description}</p>
            {d.website && <a className="small" href={d.website} target="_blank" rel="noreferrer">{d.website}</a>}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function StudentDrives() {
  const { data, loading, error, reload } = useFetch('/drives/eligible');
  const [view, setView] = useState('eligible');
  const [open, setOpen] = useState(null);
  const list = (data || []).filter((d) => (view === 'eligible' ? d.is_eligible && !d.already_applied : view === 'applied' ? d.already_applied : true));

  return (
    <>
      <PageHeader title="Placement drives" subtitle="Open drives and your eligibility for each." />
      <div className="row mb"><Seg value={view} onChange={setView} options={[['eligible', 'Eligible for me'], ['applied', 'Applied'], ['all', 'All open drives']]} /></div>
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !list.length ? <Empty icon={Briefcase} title="No drives in this view">{view === 'eligible' ? 'You have applied to every drive you are eligible for, or none are open right now.' : ''}</Empty> : (
        <div className="grid g3">
          {list.map((d) => (
            <div key={d.drive_id} className="card card-pad stack" style={{ gap: 10, cursor: 'pointer' }} onClick={() => setOpen(d.drive_id)}>
              <div className="row between"><div className="row"><CompanyLogo name={d.company_name} website={d.company_website} size={34} /><h3>{d.company_name}</h3></div>{d.already_applied ? <Badge value={d.application_status} /> : d.is_eligible ? <Badge color="green">Eligible</Badge> : <Badge color="gray">Not eligible</Badge>}</div>
              <div><b style={{ color: 'var(--ink)' }}>{d.job_title}</b><div className="small muted row" style={{ gap: 4 }}><MapPin size={13} />{d.location} · {title(d.job_type)}</div></div>
              <div className="row between">
                <span style={{ fontFamily: 'var(--display)', fontSize: 22, fontWeight: 600, color: 'var(--ink)' }}>{lpa(d.ctc_lpa)}</span>
                <span className={`small ${daysLeft(d.apply_deadline).includes('today') ? 'strong' : 'muted'}`}>{daysLeft(d.apply_deadline)}</span>
              </div>
              <div className="small muted">Min CGPA {d.min_cgpa} · apply by {fmtDate(d.apply_deadline)}</div>
              {!d.is_eligible && !d.already_applied && <div className="alert warn small" style={{ padding: '8px 10px' }}><Lock />{d.reason}</div>}
              {d.already_applied && <div className="small row" style={{ color: 'var(--success)' }}><CheckCircle2 size={15} /> Application submitted</div>}
            </div>
          ))}
        </div>
      )}
      {open && <DriveModal id={open} onClose={() => setOpen(null)} onApplied={() => { setOpen(null); reload(); }} />}
    </>
  );
}
