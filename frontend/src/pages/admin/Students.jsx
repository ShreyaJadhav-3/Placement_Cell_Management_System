import { useEffect, useState } from 'react';
import { GraduationCap, Search } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { fmtDate, lpa } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Person, useToast } from '../../components/ui';

function StudentModal({ id, onClose, onSaved }) {
  const { data: s, loading, reload } = useFetch(`/admin/students/${id}`);
  const { data: depts } = useFetch('/public/departments');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const toast = useToast();
  useEffect(() => { if (s) setEdit({ cgpa: s.cgpa, active_backlogs: s.active_backlogs, tenth_percent: s.tenth_percent, twelfth_percent: s.twelfth_percent ?? '', diploma_percent: s.diploma_percent ?? '', dept_id: s.dept_id, batch_year: s.batch_year, placement_status: s.placement_status }); }, [s]);

  const save = async () => {
    setErr('');
    try {
      const body = { ...edit, twelfth_percent: edit.twelfth_percent === '' ? null : edit.twelfth_percent, diploma_percent: edit.diploma_percent === '' ? null : edit.diploma_percent };
      if (body.placement_status === 'PLACED') delete body.placement_status;   // PLACED is set only by the offer trigger
      await api.patch(`/admin/students/${id}`, body);
      toast.success('Academic record updated');
      reload(); onSaved();
    } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <Modal open wide onClose={onClose} title={s ? s.full_name : 'Student'}>
      {loading || !s || !edit ? <Loading /> : (
        <div className="grid g2">
          <div className="stack">
            <div className="row"><Badge value={s.placement_status} /><Badge value={s.account_status} /><span className="small muted">{s.roll_no} · {s.dept_name}</span></div>
            <dl className="kv">
              <dt>Email</dt><dd>{s.email}</dd><dt>Phone</dt><dd>{s.phone || '—'}</dd>
              <dt>Age (derived)</dt><dd>{s.age} · born {fmtDate(s.dob)}</dd>
              <dt>Address</dt><dd>{[s.city, s.state, s.pincode].filter(Boolean).join(', ') || '—'}</dd>
              <dt>Resume</dt><dd>{s.resume_url ? <a href={s.resume_url} target="_blank" rel="noreferrer">Open link</a> : '—'}</dd>
            </dl>
            <div><h3 className="mb">Skills</h3><div className="row wrap">{s.skill_list.length ? s.skill_list.map((k) => <span key={k.skill_name} className="chip">{k.skill_name} · {k.proficiency}/5</span>) : <span className="muted small">None added</span>}</div></div>
            <div><h3 className="mb">Applications</h3>
              {s.applications.length ? s.applications.map((a) => (
                <div key={a.application_id} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid #f0ede6' }}>
                  <span><b>{a.company_name}</b> <span className="muted">· {a.job_title} · {lpa(a.ctc_lpa)}</span></span>
                  <span className="row"><Badge value={a.status} />{a.offer_status && <Badge value={a.offer_status} />}</span>
                </div>
              )) : <span className="muted small">No applications</span>}
            </div>
          </div>
          <div className="card card-pad" style={{ background: 'var(--surface-2)' }}>
            <h3>Academic record</h3>
            <p className="small muted mb">Only the TnP office can change these fields.</p>
            <div className="form-grid">
              <Field label="CGPA"><input className="input" type="number" step="0.01" value={edit.cgpa} onChange={(e) => setEdit({ ...edit, cgpa: e.target.value })} /></Field>
              <Field label="Active backlogs"><input className="input" type="number" value={edit.active_backlogs} onChange={(e) => setEdit({ ...edit, active_backlogs: e.target.value })} /></Field>
              <Field label="10th %"><input className="input" type="number" step="0.01" value={edit.tenth_percent} onChange={(e) => setEdit({ ...edit, tenth_percent: e.target.value })} /></Field>
              <Field label="12th %"><input className="input" type="number" step="0.01" value={edit.twelfth_percent} onChange={(e) => setEdit({ ...edit, twelfth_percent: e.target.value })} /></Field>
              <Field label="Diploma %"><input className="input" type="number" step="0.01" value={edit.diploma_percent} onChange={(e) => setEdit({ ...edit, diploma_percent: e.target.value })} /></Field>
              <Field label="Batch"><input className="input" type="number" value={edit.batch_year} onChange={(e) => setEdit({ ...edit, batch_year: e.target.value })} /></Field>
              <Field label="Department"><select className="input" value={edit.dept_id} onChange={(e) => setEdit({ ...edit, dept_id: e.target.value })}>{depts?.map((d) => <option key={d.dept_id} value={d.dept_id}>{d.dept_code}</option>)}</select></Field>
              <Field label="Placement status" help="PLACED comes only from an accepted offer">
                <select className="input" value={edit.placement_status} onChange={(e) => setEdit({ ...edit, placement_status: e.target.value })} disabled={s.placement_status === 'PLACED'}>
                  {s.placement_status === 'PLACED' && <option value="PLACED">Placed</option>}
                  <option value="UNPLACED">Unplaced</option><option value="OPTED_OUT">Opted out (higher studies etc.)</option>
                </select></Field>
            </div>
            <div className="mt"><ErrorBox error={err} /></div>
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={save}>Save record</button></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Students() {
  const [f, setF] = useState({ q: '', dept: '', batch: '', status: '', sort: 'roll', dir: 'asc', page: 1 });
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const { data: depts } = useFetch('/public/departments');
  const { data: batches } = useFetch('/admin/batches');
  const params = Object.fromEntries(Object.entries({ ...f, pageSize: 20 }).filter(([, v]) => v !== ''));
  const { data, loading, error, reload } = useFetch('/admin/students', { params });

  useEffect(() => { const t = setTimeout(() => setF((s) => ({ ...s, q, page: 1 })), 300); return () => clearTimeout(t); }, [q]);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value, page: 1 }));
  const sortBy = (k) => setF((s) => ({ ...s, sort: k, dir: s.sort === k && s.dir === 'asc' ? 'desc' : 'asc' }));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const arrow = (k) => (f.sort === k ? (f.dir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <>
      <PageHeader title="Students" subtitle="Search and filter students, and update academic records." />
      <Card pad={false}>
        <div className="toolbar">
          <div className="search" style={{ flex: 1, minWidth: 220 }}><Search /><input className="input" style={{ width: '100%' }} placeholder="Name, roll no. or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input" value={f.dept} onChange={set('dept')}><option value="">All departments</option>{depts?.map((d) => <option key={d.dept_id} value={d.dept_id}>{d.dept_code}</option>)}</select>
          <select className="input" value={f.batch} onChange={set('batch')}><option value="">All batches</option>{batches?.map((b) => <option key={b} value={b}>{b}</option>)}</select>
          <select className="input" value={f.status} onChange={set('status')}><option value="">Any status</option><option value="PLACED">Placed</option><option value="UNPLACED">Unplaced</option><option value="OPTED_OUT">Opted out</option></select>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="card-body"><ErrorBox error={error} /></div> : data.rows.length === 0 ? <Empty icon={GraduationCap} title="No students match" /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr>
              <th style={{ cursor: 'pointer' }} onClick={() => sortBy('name')}>Student{arrow('name')}</th>
              <th style={{ cursor: 'pointer' }} onClick={() => sortBy('roll')}>Roll no.{arrow('roll')}</th>
              <th>Dept · Batch</th>
              <th className="num" style={{ cursor: 'pointer' }} onClick={() => sortBy('cgpa')}>CGPA{arrow('cgpa')}</th>
              <th className="num">Backlogs</th><th className="num">Applied</th>
              <th className="num" style={{ cursor: 'pointer' }} onClick={() => sortBy('offers')}>Offers{arrow('offers')}</th>
              <th>Status</th></tr></thead>
            <tbody>{data.rows.map((s) => (
              <tr key={s.student_id} className="clickable" onClick={() => setOpen(s.student_id)}>
                <td><Person name={s.full_name} sub={s.email} /></td>
                <td className="mono">{s.roll_no}</td>
                <td>{s.dept_code} · {s.batch_year}</td>
                <td className="num strong">{s.cgpa}</td><td className="num">{s.active_backlogs}</td>
                <td className="num">{s.total_applications}</td><td className="num">{s.offers_received}{s.best_ctc ? <div className="tiny muted">{lpa(s.best_ctc)}</div> : null}</td>
                <td><Badge value={s.placement_status} />{s.account_status !== 'ACTIVE' && <> <Badge value={s.account_status} /></>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {data && <div className="pagination">
          <span>{data.total} students · page {f.page} of {pages}</span>
          <button className="btn sm" disabled={f.page <= 1} onClick={() => setF((s) => ({ ...s, page: s.page - 1 }))}>Previous</button>
          <button className="btn sm" disabled={f.page >= pages} onClick={() => setF((s) => ({ ...s, page: s.page + 1 }))}>Next</button>
        </div>}
      </Card>
      {open && <StudentModal id={open} onClose={() => setOpen(null)} onSaved={reload} />}
    </>
  );
}
