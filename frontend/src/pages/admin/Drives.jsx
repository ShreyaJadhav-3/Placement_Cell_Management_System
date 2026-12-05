import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Plus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { daysLeft, fmtDate, lpa, title } from '../../lib/format';
import CompanyLogo from '../../components/CompanyLogo';
import { Badge, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Seg, useToast } from '../../components/ui';

const ROUND_TYPES = ['APTITUDE', 'CODING', 'GROUP_DISCUSSION', 'TECHNICAL', 'HR'];
const blank = () => ({
  company_id: '', job_title: '', job_type: 'FULL_TIME', location: '', ctc_lpa: '', stipend_monthly: '',
  min_cgpa: 6, max_backlogs: 0, min_tenth: 60, min_twelfth: 60, eligible_batch: new Date().getFullYear() + 1,
  openings: 1, apply_deadline: '', drive_date: '', status: 'OPEN', job_description: '', dept_ids: [],
  rounds: [{ round_type: 'APTITUDE', round_name: 'Online Test' }, { round_type: 'TECHNICAL', round_name: 'Technical Interview' }, { round_type: 'HR', round_name: 'HR Interview' }],
});

export function DriveForm({ open, onClose, onSaved, initial }) {
  const toast = useToast();
  const { data: companies } = useFetch(open ? '/companies' : null);
  const { data: depts } = useFetch(open ? '/public/departments' : null);
  const [v, setV] = useState(initial || blank());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  const setRound = (i, k, val) => setV((s) => ({ ...s, rounds: s.rounds.map((r, j) => (j === i ? { ...r, [k]: val } : r)) }));
  const toggleDept = (id) => setV((s) => ({ ...s, dept_ids: s.dept_ids.includes(id) ? s.dept_ids.filter((d) => d !== id) : [...s.dept_ids, id] }));

  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (!v.apply_deadline) throw new Error('Set an application deadline');
      const body = {
        ...v, stipend_monthly: v.stipend_monthly === '' || v.stipend_monthly == null ? null : v.stipend_monthly,
        job_description: v.job_description || '', drive_date: v.drive_date || '',
        apply_deadline: new Date(v.apply_deadline).toISOString(),
      };
      const r = initial?.drive_id ? await api.put(`/drives/${initial.drive_id}`, body) : await api.post('/drives', body);
      toast.success(initial?.drive_id ? 'Drive updated' : 'Drive created');
      onSaved?.(r.data);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} wide title={initial?.drive_id ? 'Edit drive' : 'New placement drive'}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save drive'}</button></>}>
      <div className="form-grid">
        <Field label="Company"><select className="input" value={v.company_id} onChange={set('company_id')}>
          <option value="">Select company</option>{companies?.map((c) => <option key={c.company_id} value={c.company_id}>{c.company_name}</option>)}</select></Field>
        <Field label="Job title"><input className="input" value={v.job_title} onChange={set('job_title')} /></Field>
        <Field label="Job type"><select className="input" value={v.job_type} onChange={set('job_type')}>
          <option value="FULL_TIME">Full time</option><option value="INTERNSHIP">Internship</option><option value="INTERNSHIP_PPO">Internship + PPO</option></select></Field>
        <Field label="Location"><input className="input" value={v.location} onChange={set('location')} /></Field>
        <Field label="CTC (LPA)"><input className="input" type="number" step="0.01" value={v.ctc_lpa} onChange={set('ctc_lpa')} /></Field>
        <Field label="Stipend / month" help="Required for internships"><input className="input" type="number" value={v.stipend_monthly ?? ''} onChange={set('stipend_monthly')} /></Field>
        <Field label="Minimum CGPA"><input className="input" type="number" step="0.01" value={v.min_cgpa} onChange={set('min_cgpa')} /></Field>
        <Field label="Max active backlogs"><input className="input" type="number" value={v.max_backlogs} onChange={set('max_backlogs')} /></Field>
        <Field label="Min 10th %"><input className="input" type="number" value={v.min_tenth} onChange={set('min_tenth')} /></Field>
        <Field label="Min 12th / Diploma %"><input className="input" type="number" value={v.min_twelfth} onChange={set('min_twelfth')} /></Field>
        <Field label="Eligible batch"><input className="input" type="number" value={v.eligible_batch} onChange={set('eligible_batch')} /></Field>
        <Field label="Openings"><input className="input" type="number" value={v.openings} onChange={set('openings')} /></Field>
        <Field label="Apply deadline"><input className="input" type="datetime-local" value={v.apply_deadline} onChange={set('apply_deadline')} /></Field>
        <Field label="Drive date"><input className="input" type="date" value={v.drive_date || ''} onChange={set('drive_date')} /></Field>
        <Field label="Eligible branches" full help="None selected = all branches may apply">
          <div className="row wrap">{depts?.map((d) => (
            <button type="button" key={d.dept_id} className={`chip ${v.dept_ids.includes(d.dept_id) ? 'on' : ''}`} onClick={() => toggleDept(d.dept_id)}>{d.dept_code}</button>
          ))}</div>
        </Field>
        <Field label="Selection rounds" full help="Candidates who clear the last round are selected and receive an offer.">
          <div className="stack" style={{ gap: 8 }}>
            {v.rounds.map((r, i) => (
              <div key={i} className="row">
                <span className="badge plain gray" style={{ width: 70, justifyContent: 'center' }}>Round {i + 1}</span>
                <select className="input" style={{ width: 190 }} value={r.round_type} onChange={(e) => setRound(i, 'round_type', e.target.value)}>
                  {ROUND_TYPES.map((t) => <option key={t} value={t}>{title(t)}</option>)}</select>
                <input className="input" value={r.round_name} onChange={(e) => setRound(i, 'round_name', e.target.value)} />
                <button type="button" className="btn ghost icon-btn" disabled={v.rounds.length === 1}
                  onClick={() => setV((s) => ({ ...s, rounds: s.rounds.filter((_, j) => j !== i) }))}><Trash2 /></button>
              </div>
            ))}
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }}
              onClick={() => setV((s) => ({ ...s, rounds: [...s.rounds, { round_type: 'TECHNICAL', round_name: `Round ${s.rounds.length + 1}` }] }))}><Plus /> Add round</button>
          </div>
        </Field>
        <Field label="Job description" full><textarea className="input" value={v.job_description || ''} onChange={set('job_description')} /></Field>
        {!initial?.drive_id && <Field label="Publish as"><select className="input" value={v.status} onChange={set('status')}><option value="OPEN">Open now</option><option value="DRAFT">Draft</option></select></Field>}
      </div>
      <div className="mt"><ErrorBox error={err} /></div>
    </Modal>
  );
}

export default function AdminDrives() {
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const { data, loading, error, reload } = useFetch('/drives', { params: status ? { status } : {} });

  return (
    <>
      <PageHeader title="Placement drives" subtitle="Create drives, track applicants and run selection rounds."
        actions={<button className="btn primary" onClick={() => setCreating(true)}><Plus /> New drive</button>} />
      <Card pad={false}>
        <div className="toolbar">
          <Seg value={status} onChange={setStatus} options={[['', 'All'], ['OPEN', 'Open'], ['CLOSED', 'In process'], ['COMPLETED', 'Completed'], ['DRAFT', 'Draft']]} />
        </div>
        {loading ? <Loading /> : error ? <div className="card-body"><ErrorBox error={error} /></div> : data.length === 0 ? <Empty icon={Briefcase} title="No drives" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Company & role</th><th>Status</th><th className="num">CTC</th><th>Eligibility</th><th>Deadline</th><th className="num">Applicants</th><th className="num">In process</th><th className="num">Selected</th></tr></thead>
            <tbody>{data.map((d) => (
              <tr key={d.drive_id} className="clickable" onClick={() => nav(`/app/drives/${d.drive_id}`)}>
                <td><div className="row"><CompanyLogo name={d.company_name} website={d.company_website} size={34} /><div><b className="strong" style={{ color: 'var(--ink)' }}>{d.company_name}</b><div className="small muted">{d.job_title} · {title(d.job_type)} · {d.location}</div></div></div></td>
                <td><Badge value={d.status} /></td>
                <td className="num nowrap">{lpa(d.ctc_lpa)}</td>
                <td className="small">≥ {d.min_cgpa} CGPA · {d.eligible_batch}<div className="muted">{d.eligible_depts || 'All branches'}</div></td>
                <td className="small nowrap">{fmtDate(d.apply_deadline)}{d.status === 'OPEN' && <div className="muted">{daysLeft(d.apply_deadline)}</div>}</td>
                <td className="num">{d.applicants}</td><td className="num">{d.shortlisted + d.in_process}</td><td className="num strong">{d.selected}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
      {creating && <DriveForm open onClose={() => setCreating(false)} onSaved={(d) => { setCreating(false); reload(); nav(`/app/drives/${d.drive_id}`); }} />}
    </>
  );
}
