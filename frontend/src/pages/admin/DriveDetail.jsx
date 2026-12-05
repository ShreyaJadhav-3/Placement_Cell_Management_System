import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Pencil, Save, Trash2, Users } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { fmtDate, fmtDateTime, lpa, title } from '../../lib/format';
import CompanyLogo from '../../components/CompanyLogo';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Person, Seg, Tabs, useToast } from '../../components/ui';
import { DriveForm } from './Drives';

const NEXT = { DRAFT: [['OPEN', 'Publish (open)']], OPEN: [['CLOSED', 'Close applications'], ['DRAFT', 'Move to draft']], CLOSED: [['OPEN', 'Re-open'], ['COMPLETED', 'Finalize drive']], COMPLETED: [] };

export default function DriveDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const drive = useFetch(`/drives/${id}`);
  const apps = useFetch(`/drives/${id}/applicants`);
  const [tab, setTab] = useState('applicants');
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState([]);
  const [round, setRound] = useState(1);
  const [results, setResults] = useState({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const d = drive.data;
  const list = apps.data || [];
  const shown = filter ? list.filter((a) => a.status === filter) : list;

  // candidates who can be evaluated in the chosen round
  const evaluable = useMemo(() => list.filter((a) => {
    const prev = round === 1 || a.rounds[round - 1]?.result === 'PASSED';
    return prev && (['SHORTLISTED', 'IN_PROCESS'].includes(a.status) || a.rounds[round]);
  }), [list, round]);

  const reloadAll = () => { drive.reload(); apps.reload(); setPicked([]); setResults({}); };

  const changeStatus = async (status) => {
    if (status === 'COMPLETED' && !confirm('Finalize this drive? Everyone still in process will be marked as not selected.')) return;
    try {
      const r = await api.patch(`/drives/${id}/status`, { status });
      toast.success(`Drive is now ${title(status)}${r.data.rejected ? ` · ${r.data.rejected} auto-rejected` : ''}`);
      reloadAll();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const shortlist = async (status) => {
    try {
      const r = await api.post(`/drives/${id}/shortlist`, { application_ids: picked, status });
      toast.success(`${r.data.updated} application(s) ${status.toLowerCase()}`);
      reloadAll();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const saveRound = async () => {
    const payload = Object.entries(results).filter(([, r]) => r.result).map(([appId, r]) => ({
      application_id: Number(appId), result: r.result, score: r.score === '' || r.score == null ? null : Number(r.score),
    }));
    if (!payload.length) return toast.error('Set a result for at least one candidate');
    setBusy(true);
    try {
      await api.post(`/drives/${id}/rounds/${round}/results`, { results: payload });
      toast.success(`Round ${round} results saved for ${payload.length} candidate(s)`);
      reloadAll();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };

  const exportCsv = async () => {
    const r = await api.get(`/drives/${id}/export.csv`, { responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.data);
    a.download = `${d.company_name}-${d.job_title}-applicants.csv`.replace(/[^\w.-]+/g, '_');
    a.click();
  };

  const remove = async () => {
    if (!confirm('Delete this draft drive?')) return;
    try { await api.delete(`/drives/${id}`); nav('/app/drives'); } catch (e) { toast.error(errMsg(e)); }
  };

  if (drive.loading && !d) return <Loading />;
  if (drive.error) return <ErrorBox error={drive.error} />;

  const allPickable = shown.filter((a) => a.status === 'APPLIED').map((a) => a.application_id);
  const counts = list.reduce((m, a) => ({ ...m, [a.status]: (m[a.status] || 0) + 1 }), {});

  return (
    <>
      <Link to="/app/drives" className="small muted row" style={{ marginBottom: 10 }}><ArrowLeft size={14} /> All drives</Link>
      <PageHeader title={<span className="row" style={{ gap: 14 }}><CompanyLogo name={d.company_name} website={d.website} size={44} />{d.company_name} · {d.job_title}</span>}
        subtitle={<span className="row wrap"><Badge value={d.status} /> {title(d.job_type)} · {d.location} · {lpa(d.ctc_lpa)}{d.stipend_monthly ? ` · ₹${d.stipend_monthly.toLocaleString('en-IN')}/month stipend` : ''}</span>}
        actions={<>
          {NEXT[d.status].map(([s, l]) => <button key={s} className={`btn ${s === 'COMPLETED' ? 'accent' : ''}`} onClick={() => changeStatus(s)}>{l}</button>)}
          {d.status !== 'COMPLETED' && <button className="btn" onClick={() => setEditing(true)}><Pencil /> Edit</button>}
          <button className="btn" onClick={exportCsv} disabled={!list.length}><Download /> CSV</button>
          {d.status === 'DRAFT' && <button className="btn danger" onClick={remove}><Trash2 /></button>}
        </>} />

      <div className="grid g-1-2">
        <div className="stack">
          <Card title="Eligibility">
            <dl className="kv">
              <dt>Batch</dt><dd>{d.eligible_batch}</dd>
              <dt>Branches</dt><dd>{d.departments.length ? d.departments.map((x) => x.dept_code).join(', ') : 'All'}</dd>
              <dt>Min CGPA</dt><dd>{d.min_cgpa}</dd>
              <dt>Max backlogs</dt><dd>{d.max_backlogs}</dd>
              <dt>10th / 12th</dt><dd>{d.min_tenth}% / {d.min_twelfth}%</dd>
              <dt>Openings</dt><dd>{d.openings}</dd>
              <dt>Deadline</dt><dd>{fmtDateTime(d.apply_deadline)}</dd>
              <dt>Drive date</dt><dd>{fmtDate(d.drive_date)}</dd>
            </dl>
          </Card>
          <Card title="Selection funnel">
            {d.funnel.some((f) => f.appeared) ? (
              <ResponsiveContainer width="100%" height={40 + d.funnel.length * 42}>
                <BarChart data={d.funnel} layout="vertical" margin={{ left: 0, right: 20 }}>
                  <XAxis type="number" hide /><YAxis type="category" dataKey="round_name" width={120} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: '#f5f3ee' }} />
                  <Bar dataKey="passed" stackId="a" fill="#1d8a5a" name="Passed" />
                  <Bar dataKey="failed" stackId="a" fill="#e2b4aa" name="Failed / absent" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="stack" style={{ gap: 6 }}>{d.rounds.map((r) => <div key={r.round_no} className="row small"><span className="badge plain gray">R{r.round_no}</span>{r.round_name} <span className="muted">· {title(r.round_type)}</span></div>)}</div>}
          </Card>
        </div>

        <Card pad={false}>
          <div style={{ padding: '6px 16px 0' }}><Tabs value={tab} onChange={setTab} tabs={[['applicants', `Applicants (${list.length})`], ['rounds', 'Enter round results'], ['about', 'Job description']]} /></div>
          {tab === 'about' && <div className="card-body" style={{ whiteSpace: 'pre-wrap' }}>{d.job_description || 'No description.'}<div className="divider" /><div className="small muted">{d.company_description}</div></div>}

          {tab === 'applicants' && (apps.loading ? <Loading /> : (
            <>
              <div className="toolbar" style={{ borderTop: 'none' }}>
                <Seg value={filter} onChange={setFilter} options={[['', 'All'], ...['APPLIED', 'SHORTLISTED', 'IN_PROCESS', 'SELECTED', 'REJECTED'].map((s) => [s, `${title(s)} ${counts[s] || 0}`])]} />
                <span style={{ flex: 1 }} />
                {picked.length > 0 && <>
                  <span className="small muted">{picked.length} selected</span>
                  <button className="btn sm success" onClick={() => shortlist('SHORTLISTED')}>Shortlist</button>
                  <button className="btn sm danger" onClick={() => shortlist('REJECTED')}>Reject</button>
                </>}
              </div>
              {shown.length === 0 ? <Empty icon={Users} title="No applicants in this view" /> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr>
                    <th style={{ width: 30 }}><input type="checkbox" aria-label="select all" checked={allPickable.length > 0 && allPickable.every((x) => picked.includes(x))}
                      onChange={(e) => setPicked(e.target.checked ? allPickable : [])} disabled={!allPickable.length} /></th>
                    <th>Student</th><th className="num">CGPA</th><th>Rounds</th><th>Status</th></tr></thead>
                  <tbody>{shown.map((a) => (
                    <tr key={a.application_id}>
                      <td><input type="checkbox" disabled={a.status !== 'APPLIED'} checked={picked.includes(a.application_id)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, a.application_id] : p.filter((x) => x !== a.application_id)))} /></td>
                      <td><Person name={a.full_name} sub={`${a.roll_no} · ${a.dept_code}${a.placement_status === 'PLACED' ? ' · already placed' : ''}`} /></td>
                      <td className="num">{a.cgpa}</td>
                      <td><div className="row" style={{ gap: 4 }}>{d.rounds.map((r) => {
                        const x = a.rounds[r.round_no];
                        return <span key={r.round_no} title={`${r.round_name}: ${x ? x.result : 'not evaluated'}${x?.score != null ? ` (${x.score})` : ''}`}
                          className={`badge plain ${x?.result === 'PASSED' ? 'green' : x?.result === 'FAILED' ? 'red' : x ? 'gray' : ''}`} style={{ minWidth: 30, justifyContent: 'center' }}>R{r.round_no}</span>;
                      })}</div></td>
                      <td><Badge value={a.status} />{a.offer_status && <div className="tiny muted mt-sm">offer {a.offer_status.toLowerCase()}</div>}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </>
          ))}

          {tab === 'rounds' && (
            <div className="card-body">
              <div className="row wrap mb">
                <Seg value={round} onChange={(r) => { setRound(r); setResults({}); }} options={d.rounds.map((r) => [r.round_no, `R${r.round_no} · ${r.round_name}`])} />
              </div>
              <p className="small muted mb">{round === 1 ? 'All shortlisted candidates are listed.' : `Only candidates who cleared round ${round - 1} are listed.`} Candidates who pass the final round are selected and receive an offer.</p>
              {evaluable.length === 0 ? <Empty title="No candidates for this round">Shortlist applicants first, or evaluate the previous round.</Empty> : (
                <>
                  <div className="row mb small">
                    Mark all:
                    {['PASSED', 'FAILED', 'ABSENT'].map((r) => <button key={r} className="btn sm" onClick={() => setResults(Object.fromEntries(evaluable.map((a) => [a.application_id, { ...(results[a.application_id] || {}), result: r }])))}>{title(r)}</button>)}
                  </div>
                  <div className="table-wrap"><table className="table">
                    <thead><tr><th>Candidate</th><th>Current</th><th>Result</th><th style={{ width: 110 }}>Score</th></tr></thead>
                    <tbody>{evaluable.map((a) => {
                      const cur = a.rounds[round];
                      const val = results[a.application_id] || {};
                      return (
                        <tr key={a.application_id}>
                          <td><Person name={a.full_name} sub={`${a.roll_no} · CGPA ${a.cgpa}`} /></td>
                          <td>{cur ? <Badge value={cur.result} /> : <span className="muted small">—</span>}</td>
                          <td><Seg value={val.result ?? ''} onChange={(r) => setResults((s) => ({ ...s, [a.application_id]: { ...val, result: r } }))}
                            options={[['PASSED', 'Pass'], ['FAILED', 'Fail'], ['ABSENT', 'Absent']]} /></td>
                          <td><input className="input" type="number" min="0" max="100" placeholder={cur?.score ?? ''} value={val.score ?? ''}
                            onChange={(e) => setResults((s) => ({ ...s, [a.application_id]: { ...val, score: e.target.value } }))} /></td>
                        </tr>
                      );
                    })}</tbody>
                  </table></div>
                  <div className="row mt" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn primary" disabled={busy} onClick={saveRound}><Save /> {busy ? 'Saving…' : `Save round ${round}`}</button>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      </div>
      {editing && <DriveForm open initial={{
        ...d, apply_deadline: new Date(new Date(d.apply_deadline).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16),
        dept_ids: d.departments.map((x) => x.dept_id), rounds: d.rounds.map(({ round_type, round_name }) => ({ round_type, round_name })),
        stipend_monthly: d.stipend_monthly ?? '',
      }} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reloadAll(); }} />}
    </>
  );
}
